export function sortRecentChats(chats, mode = 'recent') {
  return [...chats].sort((a, b) => {
    const pinOrder = Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned));
    if (pinOrder) return pinOrder;
    if (mode === 'name') return (a.title || '').localeCompare(b.title || '', undefined, {sensitivity:'base'});
    return (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0);
  });
}

export function selectRecentChat(id, onSelect) {
  if (id == null || typeof onSelect !== 'function') return false;
  onSelect(id);
  return true;
}
