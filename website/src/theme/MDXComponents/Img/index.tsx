import React, {type ReactNode} from 'react';
import clsx from 'clsx';
import useBaseUrl from '@docusaurus/useBaseUrl';
import OriginalMDXImg from '@theme-original/MDXComponents/Img';
import ThemedImage from '@theme/ThemedImage';
import type {Props} from '@theme/MDXComponents/Img';

import styles from './styles.module.css';

function getDiagramOutput(src: string | undefined, title: string | undefined) {
  const titleMatch = title?.match(/^diagram:([a-z0-9/-]+)$/i);
  if (titleMatch) {
    return titleMatch[1];
  }
  if (!src) {
    return undefined;
  }
  const pathMatch = src.match(/\/img\/diagrams\/([a-z0-9/-]+)\.svg(?:[?#].*)?$/i);
  if (pathMatch && !/\.(?:light|dark)\.svg(?:[?#].*)?$/i.test(src)) {
    return pathMatch[1];
  }

  const dataPrefix = 'data:image/svg+xml;base64,';
  if (!src.startsWith(dataPrefix)) {
    return undefined;
  }
  try {
    const svg = atob(src.slice(dataPrefix.length));
    return svg.match(/&quot;output&quot;:&quot;([a-z0-9/-]+)&quot;/i)?.[1];
  } catch {
    return undefined;
  }
}

export default function MDXImg(props: Props): ReactNode {
  const output = getDiagramOutput(props.src, props.title);
  const lightSource = useBaseUrl(output ? `/img/diagrams/${output}.light.svg` : '');
  const darkSource = useBaseUrl(output ? `/img/diagrams/${output}.dark.svg` : '');
  if (!output) {
    return <OriginalMDXImg {...props} />;
  }

  const {src: _src, title: _title, alt = '', className, ...imageProps} = props;
  return (
    <ThemedImage
      {...imageProps}
      alt={alt}
      className={clsx(styles.diagramImage, className)}
      decoding="async"
      loading="lazy"
      sources={{light: lightSource, dark: darkSource}}
    />
  );
}
