import type {
  AiStudioProjectSnapshot,
  BridgeChatMessage,
  ChatChannelId,
  ChatEngineMode,
  ChatInteractionMode,
  MitekBridgeState,
} from '../types/mitekBridge.ts';
import { buildDefaultChannelWelcomeMessages } from './builtInAiEngines.ts';
import {
  ENGINE_LABEL_A100,
  isExplicitOperationalCommand,
  runA100ChannelTurn,
  readA100Documents,
  type A100EngineReply,
} from './a100Engine.ts';
import { executeDeterministicChatBridgeCommand } from './mitekBridgeEngine.ts';
import {
  buildAnastazjaWelcomeMessage,
  isAnastazjaOsState,
  recordAiAccountActivity,
} from './mitekShadowOsEngine.ts';
import {
  buildChatSphericalSnapshot,
  buildSuggestedActionsForTurn,
  evaluateSphericalPointAlgorithm,
} from './anastazjaSphericalEngine.ts';
import {
  classifyNeuralApiError,
  generateA100NeuralChatTurn,
  neuralReply,
} from './a100NeuralClient.ts';

export const MAX_CHAT_MESSAGES_PER_CHANNEL = 40;

export function retainBoundedChatMessages(
  messages: BridgeChatMessage[],
  maxPerChannel = MAX_CHAT_MESSAGES_PER_CHANNEL,
): BridgeChatMessage[] {
  const counts: Record<ChatChannelId, number> = {
    mitek_1: 0,
    linux_shadow_si_vm: 0,
    all: 0,
  };
  const retainedReversed: BridgeChatMessage[] = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    const ch: ChatChannelId = msg.channel ?? 'mitek_1';
    if (counts[ch] < maxPerChannel) {
      counts[ch] += 1;
      retainedReversed.push(msg);
    }
  }
  return retainedReversed.reverse();
}

export function appendOperatorChatMessage(
  state: MitekBridgeState,
  rawText: string,
  channel?: ChatChannelId,
  nowIso = new Date().toISOString(),
): {
  state: MitekBridgeState;
  userMessage: BridgeChatMessage;
} {
  const cleanText = rawText.trim();
  const targetChannel: ChatChannelId = channel ?? state.activeChatChannel ?? 'all';
  const userMessage: BridgeChatMessage = {
    id: `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'operator',
    senderName: 'Mateusz Mitek',
    participantId: 'operator',
    channel: targetChannel,
    content: cleanText,
    ts: nowIso,
  };

  const retainedMessages = retainBoundedChatMessages([
    ...state.chatMessages,
    userMessage,
  ]);

  return {
    userMessage,
    state: {
      ...state,
      syncRevision: state.syncRevision + 1,
      activeChatChannel: targetChannel,
      chatEngineMode: 'builtin',
      chatMessages: retainedMessages,
    },
  };
}

export async function processBridgeChatTurn(
  state: MitekBridgeState,
  userText: string,
  options: {
    documents?: { name: string; text: string }[];
    apiKey?: string;
    channel?: ChatChannelId;
    engineMode?: ChatEngineMode;
    chatMode?: ChatInteractionMode;
    projectSnapshot?: AiStudioProjectSnapshot;
    onNetworkStateChange?: (next: MitekBridgeState) => void;
    nowIso?: string;
    prePersistedUserMessage?: BridgeChatMessage;
  } = {},
): Promise<{
  state: MitekBridgeState;
  userMessage: BridgeChatMessage;
  replyMessage: BridgeChatMessage;
  replyMessages: BridgeChatMessage[];
}> {
  const startedAt = Date.now();
  const nowIso = options.nowIso ?? new Date().toISOString();
  const cleanText = userText.trim();
  const channel: ChatChannelId =
    options.prePersistedUserMessage?.channel ??
    options.channel ??
    state.activeChatChannel ??
    'mitek_1';
  // Strictly lock all chat channels to the single unified A100 engine
  const engineMode: ChatEngineMode = 'builtin';

  const userMessage: BridgeChatMessage = options.prePersistedUserMessage ?? {
    id: `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'operator',
    senderName: 'Mateusz Mitek',
    participantId: 'operator',
    channel,
    content: cleanText,
    ts: nowIso,
  };

  const alreadyPersisted = Boolean(
    options.prePersistedUserMessage &&
      state.chatMessages.some((m) => m.id === options.prePersistedUserMessage?.id),
  );

  let workingState: MitekBridgeState = {
    ...state,
    activeChatChannel: channel,
    chatEngineMode: engineMode,
  };

  const stateWithoutCurrentUserMsg: MitekBridgeState = alreadyPersisted
    ? {
        ...workingState,
        chatMessages: workingState.chatMessages.filter((m) => m.id !== userMessage.id),
      }
    : workingState;

  const apiKey = options.apiKey?.trim() || '';
  const networkPermitted =
    !workingState.localLockdown?.active &&
    (Boolean(workingState.doubleVpn?.tunnelActive) ||
      Boolean(workingState.doubleVpn?.vpnDisabled) ||
      workingState.doubleVpn?.enforceDoubleVpnOnly === false);
  const canUseNeuralCore = !options.documents && Boolean(apiKey) && networkPermitted;

  let generatedReplies: A100EngineReply[];

  // 1. Offline / Air-Gap mode runs the local A100 engine.
  //    When the live A100 neural core is active, ONLY take the deterministic shortcut
  //    if an explicit, full (non-partial) deterministic command matches — never hijack
  //    free-form questions, research reports, or multi-part conversational prompts!
  const deterministicPreview =
    canUseNeuralCore && isExplicitOperationalCommand(cleanText)
      ? executeDeterministicChatBridgeCommand(
          stateWithoutCurrentUserMsg,
          cleanText,
          nowIso,
          options.projectSnapshot,
        )
      : null;

  const shouldUseDeterministicFastPath =
    !canUseNeuralCore ||
    Boolean(deterministicPreview && deterministicPreview.matched && !deterministicPreview.partialMatch);

  if (options.documents) {
    generatedReplies = [readA100Documents(cleanText, options.documents)];
  } else if (shouldUseDeterministicFastPath) {
    const builtIn = runA100ChannelTurn(
      stateWithoutCurrentUserMsg,
      cleanText,
      channel,
      nowIso,
      options.projectSnapshot,
    );
    const decommissionedToAnastazja = builtIn.replies.some((r) =>
      r.actions?.some((a) => a.action === 'decommission_mitek_and_vm_to_anastazja_os' && a.status === 'ok'),
    );
    workingState = {
      ...builtIn.state,
      chatMessages: decommissionedToAnastazja ? builtIn.state.chatMessages : workingState.chatMessages,
    };
    generatedReplies = builtIn.replies;
    options.onNetworkStateChange?.(workingState);
  } else {
    // 2. Free conversation, follow-ups, general Q&A, research reports & open commands -> Live A100 Neural Core
    const neural = await generateA100NeuralChatTurn(workingState, cleanText, channel, {
      apiKey,
      nowIso,
      chatMode: options.chatMode,
      projectSnapshot: options.projectSnapshot,
      excludeMessageId: alreadyPersisted ? userMessage.id : undefined,
    });

    if (isAnastazjaOsState(workingState.vmOs)) {
      generatedReplies = [
        {
          senderName: 'Anastazja_Os · Zintegrowana SI',
          participantId: 'linux_shadow_si_vm',
          engineName: 'Anastazja_Os · Algorytm Sferyczno-Punktowy (A100)',
          content: neuralReply(neural, 'linuxVm'),
        },
      ];
    } else if (channel === 'mitek_1') {
      generatedReplies = [
        {
          senderName: 'Statek Mitek_1 · Subagent AI Studio',
          participantId: 'mitek_1',
          engineName: ENGINE_LABEL_A100,
          content: neuralReply(neural, 'mitek1'),
        },
      ];
    } else if (channel === 'linux_shadow_si_vm') {
      generatedReplies = [
        {
          senderName: 'Linux_Shadow_SI_VM · SI VM',
          participantId: 'linux_shadow_si_vm',
          engineName: ENGINE_LABEL_A100,
          content: neuralReply(neural, 'linuxVm'),
        },
      ];
    } else {
      generatedReplies = [
        {
          senderName: 'Statek Mitek_1 · Subagent AI Studio',
          participantId: 'mitek_1',
          engineName: ENGINE_LABEL_A100,
          content: neuralReply(neural, 'mitek1'),
        },
        {
          senderName: 'Linux_Shadow_SI_VM · SI VM',
          participantId: 'linux_shadow_si_vm',
          engineName: ENGINE_LABEL_A100,
          content: neural.linuxVm,
        },
      ];
    }
  }

  const anastazjaActive = isAnastazjaOsState(workingState.vmOs);
  const alreadyProjectedOnTurn = generatedReplies.some((r) =>
    r.actions?.some(
      (a) =>
        (a.action === 'activate_anastazja_spherical_ai' || a.action === 'spherical_ai_projection') &&
        a.status === 'ok',
    ),
  );
  if (anastazjaActive && workingState.vmOs && !alreadyProjectedOnTurn) {
    const evalResult = evaluateSphericalPointAlgorithm(workingState.vmOs.sphericalAi, cleanText, nowIso);
    workingState = {
      ...workingState,
      vmOs: {
        ...workingState.vmOs,
        sphericalAi: evalResult.state,
      },
    };
  }
  const replyTs = new Date().toISOString();
  if (anastazjaActive) {
    workingState = recordAiAccountActivity(
      workingState,
      `Czat z konta anastazja_ai: „${cleanText.replace(/\s+/g, ' ').slice(0, 72)}”`,
      replyTs,
    );
  }
  const sphericalSnapshot = anastazjaActive
    ? buildChatSphericalSnapshot(workingState.vmOs?.sphericalAi)
    : undefined;
  const suggestedActions = !options.documents && anastazjaActive
    ? buildSuggestedActionsForTurn(cleanText, workingState.vmOs?.sphericalAi)
    : undefined;
  const replyMessages: BridgeChatMessage[] = generatedReplies.map((rep, idx) => ({
    id: `a-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    role: 'subagent',
    senderName: anastazjaActive ? 'Anastazja_Os · Zintegrowana SI' : rep.senderName,
    participantId: rep.participantId,
    channel: anastazjaActive ? 'linux_shadow_si_vm' : channel,
    engineName: anastazjaActive ? 'Anastazja_Os · Algorytm Sferyczno-Punktowy (A100)' : rep.engineName,
    modelUsed: anastazjaActive ? 'Anastazja_Os · Algorytm Sferyczno-Punktowy (A100)' : rep.engineName,
    ...(anastazjaActive ? { accountUsed: 'anastazja_ai' } : {}),
    ...(sphericalSnapshot ? { sphericalSnapshot } : {}),
    ...(suggestedActions && suggestedActions.length > 0 ? { suggestedActions } : {}),
    ...(options.documents ? { documentExcerpt: true } : {}),
    content: rep.content,
    ts: replyTs,
    latencyMs: Math.max(1, Date.now() - startedAt),
    ...(rep.actions && rep.actions.length > 0 ? { actions: rep.actions } : {}),
  }));

  const clearedChat = replyMessages.some((m) =>
    m.actions?.some((a) => a.action === 'clear_chat_history' && a.status === 'ok'),
  );
  const decommissionedNow = replyMessages.some((m) =>
    m.actions?.some((a) => a.action === 'decommission_mitek_and_vm_to_anastazja_os' && a.status === 'ok'),
  );
  const baseMessages = clearedChat
    ? anastazjaActive
      ? [buildAnastazjaWelcomeMessage(nowIso)]
      : buildDefaultChannelWelcomeMessages(nowIso)
    : workingState.chatMessages;
  const hasUserMessageAlready = baseMessages.some((m) => m.id === userMessage.id);
  const combined = clearedChat || decommissionedNow
    ? [...baseMessages, ...replyMessages]
    : hasUserMessageAlready
      ? [...baseMessages, ...replyMessages]
      : [...baseMessages, userMessage, ...replyMessages];
  const retainedMessages = retainBoundedChatMessages(combined);

  const replyMessage = replyMessages[0];
  return {
    state: {
      ...workingState,
      syncRevision: Math.max(state.syncRevision, workingState.syncRevision) + 1,
      chatMessages: retainedMessages,
    },
    userMessage,
    replyMessage,
    replyMessages,
  };
}
