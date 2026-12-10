export function highlightMatch(text: string, query: string) {
  if (!query || !text) return text;

  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const startIndex = lowerText.indexOf(lowerQuery);

  if (startIndex === -1) return text;

  const endIndex = startIndex + query.length;

  return (
    <>
      {text.slice(0, startIndex)}
      <span style={{ background: '#fff3b0', color: 'black' }}>{text.slice(startIndex, endIndex)}</span>
      {text.slice(endIndex)}
    </>
  );
}
