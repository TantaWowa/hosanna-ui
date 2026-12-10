import { useEffect, type ReactNode } from 'react';
import Head from '@docusaurus/Head';
import useBaseUrl from '@docusaurus/useBaseUrl';

export default function Home(): ReactNode {
  const destination = useBaseUrl('/docs/introduction');
  const redirectScript = `window.location.replace(${JSON.stringify(destination)});`;

  useEffect(() => {
    window.location.replace(destination);
  }, [destination]);

  return (
    <Head>
      <script>{redirectScript}</script>
      <meta httpEquiv="refresh" content={`0; url=${destination}`} />
      <link
        rel="canonical"
        href="https://tantawowa.github.io/hosanna-ui/docs/introduction"
      />
    </Head>
  );
}
