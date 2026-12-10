import styles from './ContactWidget.module.css';

export const HOSANNA_CONTACT_URL =
  'https://forms.clickup.com/9015673623/f/8cp0grq-5155/14TJNZ518IB9NL30CU';

export default function ContactWidget() {
  return (
    <a className={styles.contactButton} href={HOSANNA_CONTACT_URL}>
      Talk to us <span aria-hidden="true">→</span>
    </a>
  );
}
