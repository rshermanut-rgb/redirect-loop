const FONT_CELL_WIDTH = 8;
const FONT_CELL_HEIGHT = 10;
const FONT_COLUMNS = 16;
const FONT_ADVANCE = 6;

export function measureBitmapText(value) {
  return Math.max(0, String(value).length * FONT_ADVANCE - 1);
}

export function drawBitmapText(context, assets, value, x, y, align = "left") {
  const text = String(value);
  const width = measureBitmapText(text);
  let cursorX = align === "center" ? x - Math.floor(width / 2) : align === "right" ? x - width : x;
  for (const character of text) {
    const code = character.codePointAt(0);
    const index = code >= 32 && code <= 127 ? code - 32 : 31;
    const sourceX = (index % FONT_COLUMNS) * FONT_CELL_WIDTH;
    const sourceY = Math.floor(index / FONT_COLUMNS) * FONT_CELL_HEIGHT;
    context.drawImage(
      assets.pixelFont,
      sourceX,
      sourceY,
      FONT_CELL_WIDTH,
      FONT_CELL_HEIGHT,
      cursorX,
      y,
      FONT_CELL_WIDTH,
      FONT_CELL_HEIGHT
    );
    cursorX += FONT_ADVANCE;
  }
}
