export function SignalValue(props: { count: number }) {
  return (
    <group translation={[72, 230]}>
      <rectangle width={816} height={12} color="#30445D" />
      <rectangle width={136 * (props.count % 6 + 1)} height={12} color="#67DDC0" />
      <label translation={[0, 64]} text={'Signal value   ' + props.count} />
      <label translation={[0, 126]} text={props.count === 0 ? 'Waiting for input' : 'Updated by the remote'} />
    </group>
  );
}
