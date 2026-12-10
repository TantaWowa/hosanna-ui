import React, {type ReactNode} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';

export default function NavbarLogo(): ReactNode {
  const markUrl = useBaseUrl('img/hosanna-mark.svg');

  return (
    <div className="navbar-product-lockup">
      <Link
        className="navbar__brand navbar-product-home"
        to="/docs/introduction"
        aria-label="HosannaUI docs home">
        <div className="navbar__logo">
          <img src={markUrl} alt="" />
        </div>
        <span className="navbar-product-title">
          <span className="navbar-product-name">Hosanna</span>
          <span className="navbar-product-ui">UI</span>
          <span className="navbar-product-docs"> docs</span>
        </span>
      </Link>
      <a className="navbar-from-link" href="https://tantawowa.com/">
        from <span>TantaWOWA</span>
      </a>
    </div>
  );
}
