import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useIsBrowser from '@docusaurus/useIsBrowser';
import Explorer from '@site/src/components/SampleExplorer';

export default function Comparisons() {
  const interactive = useIsBrowser();
  return (
    <Layout
      title='Roku sample comparisons'
      description='Step through recorded SceneGraph samples on a Roku Ultra, Hosanna and brs-engine.'
    >
      {interactive ? (
        <Explorer />
      ) : (
        <main className='container margin-vert--lg'>
          <h1>Roku sample comparisons</h1>
          <p>
            Enable JavaScript to inspect recordings or open the{' '}
            <Link to='/docs/platforms/platforms-roku-sample-scorecard'>sample scorecard</Link>.
          </p>
        </main>
      )}
    </Layout>
  );
}
