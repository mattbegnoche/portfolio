export interface CodeSpot {
  readonly line: number;
  readonly column: number;
}

export interface CodeReveal {
  readonly line: number;
  readonly lineLast?: number;
  readonly column?: number;
  readonly spots?: readonly CodeSpot[];
}
