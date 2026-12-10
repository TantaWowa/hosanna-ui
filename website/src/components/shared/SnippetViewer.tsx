import { FC } from 'react';
import styles from '../../css/snippetViewer.module.css';
import codePreview from '@site/src/core/code-snippets.json';

type SnippetViewerProps = {
  dataKey: string;
};

type PreviewType = {
  title: string;
  code: string;
  className: string;
  sourcePath?: string;
};

const SnippetViewer: FC<SnippetViewerProps> = ({ dataKey }) => {
  const snippets = codePreview as Record<string, PreviewType>;
  const data = snippets[dataKey];

  if (!data) {
    throw new Error(
      `SnippetViewer could not find "${dataKey}". Run npm run generate-code-snippets and commit the result.`
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3>{data.title}</h3>
        {data.sourcePath ? (
          <span className={styles.sourcePath}>Source: {data.sourcePath}</span>
        ) : null}
      </div>
      <div className={styles.codeWrapper}>
        <pre className={styles.code}>
          <code>{data.code}</code>
        </pre>
      </div>
    </div>
  );
};

export default SnippetViewer;
