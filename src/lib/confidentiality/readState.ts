/** "I agree" unlocks once the agreement has been scrolled to its end (8px slack), or at once when it fits without scrolling. Pure. */
export const scrolledToEnd = (box: { scrollTop: number; clientHeight: number; scrollHeight: number }): boolean =>
  box.scrollHeight <= box.clientHeight || box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
