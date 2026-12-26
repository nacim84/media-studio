export function defaultCanvasName(number: number): string {
  return `Canvas ${number}`;
}

// Recognize old generated names without changing stored names or other user text.
export function canvasDisplayName(name: string): string {
  return name.replace(/^\u753b\u5e03 ([1-9]\d*)$/, 'Canvas $1');
}
