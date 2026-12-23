import type { Folha } from './tipos';
export function textWidth(s: string, h: number): number;
export function writePDF(s: Folha[], tema: Record<string, string>, titulo: string): Uint8Array<ArrayBuffer>;
