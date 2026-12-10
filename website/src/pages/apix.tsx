import { Redirect } from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';

const Api = () => {
  return <Redirect to={useBaseUrl('/api/modules.html')} />;
};

export default Api;
