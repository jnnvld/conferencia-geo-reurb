export interface No { name: string; attrs: Record<string, string>; children: No[]; text: string; /** Textos e elementos na ordem do arquivo. */ nos: (string | No)[] }
export function parseXml(s: string): No;
