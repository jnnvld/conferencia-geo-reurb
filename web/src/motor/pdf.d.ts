import type { Folha } from './tipos';
export function textWidth(s: string, h: number, negrito?: boolean): number;
export function writePDF(s: Folha[], tema: Record<string, string>, titulo: string, marca?: { w: number; h: number; jpg: string }): Uint8Array<ArrayBuffer>;
