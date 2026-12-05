/** Leave candidate confirmation and dismissal to the active input method. */
export function handleTextInputShortcut(event: KeyboardEvent, onEnter: () => void, onEscape: () => void) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key !== 'Enter' && event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Enter') onEnter();
  else onEscape();
}
