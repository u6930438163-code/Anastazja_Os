export const extensions = ['pdf', 'docx', 'jpg', 'jpeg', 'png', 'webp', 'txt', 'md', 'csv', 'json'];
export type Attachment = { id: string; name: string; size: number };
export function validateSelection(files: {name: string; size: number}[]) {
  for (const f of files) {
    if (!f.size || !/^[^/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]{1,140}$/.test(f.name)
      || !f.name.includes('.') || !extensions.includes(f.name.split('.').pop()!.toLowerCase()))
      throw Error('Pusty plik, błędna nazwa lub format. Obsługiwane: ' + extensions.join(', '));
  }
}
