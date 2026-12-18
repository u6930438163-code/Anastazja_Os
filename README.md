# Anastazja_Os

[Instrukcja dla AI Studio i mapa projektu](docs/Anastazja_Os_AI_Studio.md)

Anastazja_Os zawiera panel operatora, czat, mostek WebSocket pod `/ws/live-transmission`, moduły wirtualnego systemu i lokalny serwer MCP po stdio. Procesy, pliki VM i telemetria mostka są modelowane w aplikacji. Ich status nie potwierdza połączenia z zewnętrzną maszyną. Potwierdzenie stanu sieci dostarcza oddzielny monitor hosta z Linuksem.

## Uruchomienie lokalne

Użyj Node.js 24 i Bun 1.4.5. Zmienne z `.env.example` ustaw w środowisku procesu lub magazynie sekretów hosta. Plik jest wzorem. Nie wstawiaj kluczy do kodu, zmiennych `VITE_*` ani argumentów wiersza poleceń.

```bash
bun install --frozen-lockfile --ignore-scripts
npm run dev
```

Otwórz `http://127.0.0.1:3000`. Domyślnie serwer nasłuchuje na IPv4 loopback. Na zaufanej, jednoosobowej stacji ustaw hasło operatora podczas pierwszego bezpośredniego wejścia. Na współdzielonym komputerze ustaw losowy `SHADOW_ADMIN_TOKEN` przed pierwszym startem. Token ma pierwszeństwo przed zapisanym hasłem. Użyj co najmniej 32 losowych znaków ASCII bez spacji. Uszkodzony rekord hasła blokuje ponowną inicjalizację przez przeglądarkę.

Do uruchomienia wersji produkcyjnej zbuduj interfejs jako użytkownik aplikacji.

```bash
npm run build
NODE_ENV=production npm start
```

## Czat i załączniki

Kliknij spinacz przy polu wiadomości, zaznacz wiele plików albo przeciągnij je nad pole. Możesz również wkleić obraz ze schowka. Usuń zbędne pozycje krzyżykiem, wpisz pytanie i kliknij **Wyślij**. Bez pytania silnik pokaże początkowe fragmenty. Pobierz oryginał, klikając nazwę w historii.

Obsługiwane formaty to DOCX, PDF, JPG/JPEG, PNG, WebP, TXT, MD, CSV i JSON. Oryginały trafiają do prywatnego katalogu `chat-files` obok `data`. Aplikacja nie ustawia limitu bajtów pliku ani liczby plików w formularzu. Zasoby serwera, czas sesji, limity proxy i pojemność historii nadal mają znaczenie. A100 wybiera fragmenty na podstawie słów pytania. Dostępność OCR zależy od narzędzi na hoście.

**Zachowaj własne kopie oryginałów.** Serwer usuwa pliki po usunięciu wiadomości z historii, również po przekroczeniu retencji. Skrypt state-backup.mjs nie archiwizuje katalogu chat-files. Szczegóły instalacji i odzyskiwania znajdują się w instrukcji AI Studio.

## Dostęp sieciowy

| Tryb | Warunki | Dostęp |
| --- | --- | --- |
| Lokalny | Bez ustawień zdalnych | Tylko bezpośrednio przez loopback. Bez potwierdzenia hosta działa czat lokalny. |
| Double VPN | Izolacja Linux, `SHADOW_VPN_EXIT_IP`, `SHADOW_ADMIN_TOKEN` i zbudowany `dist` | Jeden dedykowany adres klienta widziany przez serwer w tunelu. Bez pośrednika. |
| Podgląd HTTPS | `SHADOW_PREVIEW_ORIGIN`, `SHADOW_PREVIEW_PROXY_IP`, `SHADOW_ADMIN_TOKEN` i zbudowany `dist` | Tylko wskazany serwer proxy oraz dokładny adres aplikacji. |

Oba tryby zdalne wymagają tokena o długości od 32 do 256 znaków ASCII bez spacji. Nie można ich łączyć. Serwer odrzuca zdalną konfigurację pierwszego hasła. Kontrola dostępu obejmuje HTTP, sondę stanu i WebSocket. Vite służy wyłącznie do lokalnego programowania.

### Podgląd za proxy

Ustaw `SHADOW_PREVIEW_ORIGIN` na pełny origin HTTPS podglądu bez końcowego ukośnika, ścieżki i symboli wieloznacznych. W `SHADOW_PREVIEW_PROXY_IP` wpisz stały adres bezpośredniego, zaufanego proxy. Proxy ma usuwać dostarczone przez klienta nagłówki przekazywania i ustawiać pojedyncze `X-Forwarded-Proto: https`. Powinno zachować publiczny Host lub podać dokładny publiczny `X-Forwarded-Host` przy lokalnym Host. Ogranicz dostęp do portu backendu na zaporze i ustaw uwierzytelnianie na bramie. Nie ufaj współdzielonemu adresowi, za którym inne usługi mogą kontrolować nagłówki.

Osadzanie panelu w ramce dopuszcza tylko własny origin oraz `https://aistudio.google.com` i `https://makersuite.google.com` w trybie podglądu. Jeśli środowisko AI Studio nie zapewnia stałego proxy i zgodnych nagłówków, ten tryb odrzuci żądania. Podgląd nie daje potwierdzenia Double VPN.

### Dwa tunele WireGuard

Launcher wymaga własnego hosta Linux, iproute2, wireguard-tools, nftables i util-linux. Użyj osobnego konta aplikacji bez uprawnień administratora. Przygotuj dwa pliki formatu `wg setconf` z jednym peerem każdy, różnymi numerycznymi adresami IPv4 i uprawnieniami root 0400 lub 0600. Pierwszy peer musi mieć w AllowedIPs adres drugiego, a drugi trasę `0.0.0.0/0`. Ustaw dedykowany adres IPv4 klienta w `SHADOW_VPN_EXIT_IP`. Przed uruchomieniem zweryfikuj konfigurację po obu stronach tunelu i przygotuj `dist`.

```bash
sudo --preserve-env=SHADOW_VPN_EXIT_IP,SHADOW_ADMIN_TOKEN \
  bash scripts/run-double-vpn.sh APP_USER /bezpieczna/sciezka/hop1.conf /bezpieczna/sciezka/hop2.conf HOP1_CIDR HOP2_CIDR DNS_IP
```

Launcher tworzy oddzielną przestrzeń sieciową. Monitor sprawdza aktualność handshake obu tuneli oraz odnowienie reguły nftables. Potwierdzenie hosta wygasa po 12 sekundach. Proces aplikacji działa bez uprawnień root i dodatkowych grup. Łącz się przez adres interfejsu serwera w tunelu i właściwy port. Serwer Node obsługuje HTTP wewnątrz tunelu. Cała droga klienta do serwera musi być szyfrowana. Nie wystawiaj portu w sieci publicznej.

Stan na dysku, komendy czatu i przycisk przywracania nie zastępują potwierdzenia hosta. Po utracie potwierdzenia aplikacja odrzuca nowe połączenia VPN i zamyka śledzone gniazda. Air-Gap zatrzymuje ruch wychodzący aplikacji. Zarządzanie przez dopuszczony kanał wejściowy pozostaje dostępne. Zanim udostępnisz usługę, sprawdź na docelowym hoście blokadę po utracie każdego z tuneli i po zatrzymaniu monitora. Sam proces Node nie zastępuje zapory systemowej.

## Dane i sesje

- Aplikacja przechowuje stan, historię rozmów i skróty haseł w `~/.local/state/shadow-si-runtime-mirror` lub katalogu `SHADOW_RUNTIME_STATE_DIR`. Wybierz prywatny katalog poza repozytorium i katalogami udostępnianymi przez serwer. Dane mają prawa 0600, katalogi 0700. Zadbaj o szyfrowanie dysku i kopii zapasowych.
- Sesja trwa do czterech godzin. Kolejne logowanie lub rotacja kluczy odwołuje wcześniejszy token i stare gniazda. Sesja zależy od bezpośredniego adresu połączenia oraz User-Agent. Za proxy adres identyfikuje pośrednika. Obowiązuje limit 12 prób logowania lub konfiguracji hasła na pięć minut.
- API wymaga tokena sesji w `X-Shadow-Session`. Klient używa `X-Shadow-Restore: 1` przy odtwarzaniu sesji z ciasteczka HttpOnly. WebSocket wymaga właściwego Origin i podprotokołów `shadow-session` oraz `shadow-token.<token>`. Wyłącz rejestrowanie ciał logowania, Cookie, Authorization, X-Shadow-Session i Sec-WebSocket-Protocol.
- Lokalny MCP działa przez `node scripts/mcp-stdio.mjs`. Udostępniaj stdio wyłącznie zaufanemu klientowi uruchomionemu na koncie operatora. Narzędzia wykonawcze mogą zmieniać stan aplikacji.
- Serwer korzysta z lokalnego silnika A100. Do czatu i analizy plików nie podawaj kluczy zewnętrznych modeli.
- W tym wydaniu serwer nie wymaga tokena GitHub ani klucza skarbca. Nie udostępniaj ich procesowi aplikacji. Po podejrzeniu ujawnienia sekretu wymień go u dostawcy i uruchom usługę ponownie.

## Kontrola zmian

```bash
npm run check
node scripts/scan-repository-secrets.mjs
node scripts/audit-dependencies.mjs
bash -n scripts/run-double-vpn.sh
```

Audyt zależności porównuje wersje z `bun.lock` z OSV oraz rejestrem npm. Skan sekretów sprawdza typowe wzorce w plikach tekstowych. Przed publikacją przejrzyj także multimedia i historię zmian. Testy korzystają z lokalnych procesów i danych testowych. Nie wykonują operacji administratora na sieci hosta.

## Zasady bezpieczeństwa i migracja

- Podgląd zdalny wymaga ustawień HTTPS opisanych powyżej. APP_URL, K_SERVICE, NG_ALLOWED_HOSTS i CSP_HEADER_VALUE nie przyznają dostępu. Podgląd w ramce dopuszcza własny origin, AI Studio i MakerSuite. Automatyczne podłączenie agenta przy pierwszym starcie podglądu zostało usunięte.
- W trybie lokalnym deweloperskim bez rekordu hasła i tokenu nadal działa dostęp loopback bez logowania. Nie używaj go na komputerze współdzielonym. W produkcji skonfiguruj token przed uruchomieniem.
- MCP domyślnie działa tylko do odczytu. Wyłącznie dla zaufanego klienta ustaw SHADOW_MCP_ALLOW_EXECUTE=1 w środowisku procesu MCP. Obejmuje to również starsze aliasy. Odizoluj proces od sekretów i nie udostępniaj stdio przez sieć.
- Tryb bez VPN w symulacji nie uprawnia do rzeczywistych połączeń. DISABLE_VPN i SHADOW_DISABLE_VPN nie wyłączają kontroli. Wywołania zewnętrzne wymagają potwierdzenia hosta. Kontrola w Node nie zastępuje reguł zapory.
- Serwer emituje na stderr zdarzenia http_rejected dla 401, 403, 429 i 5xx. Po 60 zdarzeniach na minutę wysyła audit_throttled i pomija dalsze wpisy w tym oknie. Skieruj dziennik do chronionego odbiornika i ustaw alarm na audit_throttled oraz powtarzające się 401. Po podejrzeniu przejęcia zatrzymaj usługę, wymień token i klucze dostawców, sprawdź stan i uruchom ponownie. Restart usuwa sesje z pamięci.
- Generuj spis zależności wszystkich platform poleceniem `node scripts/sbom.mjs > anastazja.cdx.json` w prywatnym katalogu roboczym z własną ścieżką wyjściową. CI wypisuje sumy SHA-256. Do potwierdzenia pochodzenia wydania potrzebny jest również podpis zaufanego systemu publikacji.

### Kopia i odtwarzanie

Zatrzymaj wszystkie procesy zapisujące stan. W prywatnym katalogu poza repozytorium i poza katalogiem stanu przygotuj jednorazowo klucz. Przechowuj go osobno w magazynie sekretów. Poniższe polecenia wymagają Node 24 i ustawienia SHADOW_RUNTIME_STATE_DIR na pełną ścieżkę. Uruchom jako właściciel danych. Użyj nowych nazw dla każdej kopii i próby odzyskania.

```bash
umask 077
private=$(mktemp -d "$HOME/anastazja-recovery.XXXXXXXX")
openssl rand -hex 32 > "$private/recovery.key"
node scripts/state-backup.mjs backup "${SHADOW_RUNTIME_STATE_DIR:?}" "$private/state.enc" "$private/recovery.key"
node scripts/state-backup.mjs restore "$private/state.enc" "$private/test-restore" "$private/recovery.key"
diff -r "$SHADOW_RUNTIME_STATE_DIR/data" "$private/test-restore/data"
```

Archiwum AES-256-GCM obejmuje mitek-bridge-state.json i opcjonalny shadow-admin-auth.json. Pozostałe pliki, tokeny środowiskowe oraz konfiguracje VPN wymagają osobnego zabezpieczenia. Katalog testowy zawiera jawne dane. Chroń go jak produkcję. Po weryfikacji przenieś klucz i kopię do oddzielnych lokalizacji. Przy odtwarzaniu wybierz nowy katalog, sprawdź zawartość i zmień SHADOW_RUNTIME_STATE_DIR. Uwzględnij możliwość przywrócenia starszego hasła. Szyfruj także dysk hosta.

### Opcjonalna usługa lokalna Linux

Szablon deploy/anastazja.service wymaga systemd, osobnego użytkownika i grupy anastazja, Node 24 w systemowym PATH oraz gotowego projektu z dist i node_modules w /opt/anastazja bez praw zapisu dla usługi. Przygotuj /etc/anastazja/operator.env jako root z prawami 0600 i pojedynczym wpisem SHADOW_ADMIN_TOKEN zawierającym 64 losowe cyfry szesnastkowe. Katalog stanu to /var/lib/anastazja. Przenieś dane świadomie przed pierwszym startem. Zweryfikuj szablon przez systemd-analyze verify i sprawdź obsługę filtrowania IP przez cgroup BPF. Profil ogranicza IP do localhost i nie służy do uruchamiania tuneli. Nie łącz go z launcherem Double VPN.

### Polecenia hosta

W terminalu OS wpisz `/host help`, `/host status` lub `/host report`. Wyniki dotyczą środowiska procesu serwera, które może być kontenerem. Raport zawiera czas, platformę, czas działania systemu oraz wolną pamięć i miejsce na dysku. Zapis zastępuje poprzedni plik data/host-report.json w katalogu stanu. Wymagana jest sesja z logowaniem hasłem lub tokenem i wyłączony tryb izolacji. Komendy hosta nie są wykonywane z odpowiedzi modelu.

### Integralność zapisu

Serwer i CLI inicjalizują nowy stan tylko przy braku pliku. Uszkodzony JSON, brak sekcji bridge lub doubleVpn oraz plik większy niż 2 MiB zatrzymują wczytywanie. Dotyczy to również starszych plików CLI, które mogły mieć do 4 MiB. Zachowaj oryginał, zatrzymaj procesy zapisujące i odtwórz sprawdzoną kopię w nowym katalogu. Przy przekroczeniu limitu zmniejsz dane na kopii roboczej przed ponownym uruchomieniem.

Zapis stanu odbywa się synchronicznie. Po błędzie zapisu stan w pamięci może różnić się od ostatniego zapisu na dysku. Sprawdź dziennik i miejsce na dysku przed restartem. Odtwarzanie wymaga prywatnego katalogu nadrzędnego. Po przymusowym przerwaniu procesu sprawdź, czy nie pozostał tymczasowy katalog .shadow-restore-* z odszyfrowanymi danymi.
