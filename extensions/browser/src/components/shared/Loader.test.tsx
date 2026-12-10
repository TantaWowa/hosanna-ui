import { render, screen } from '@testing-library/react';
import Loader from './Loader';

describe('Loader', () => {
  it('renders with default styles', () => {
    render(<Loader />);

    const loader = screen.getByLabelText('Loading node details');
    expect(loader).toBeInTheDocument();
    expect(loader).toHaveClass('w-8', 'h-8', 'border-3', 'border-cyan-400', 'text-gray-400', 'animate-spin');
  });

  it('applies custom className', () => {
    const customClass = 'custom-loader-class';
    render(<Loader className={customClass} />);

    const loader = screen.getByLabelText('Loading node details');
    expect(loader).toHaveClass(customClass);
  });

  it('has proper accessibility attributes', () => {
    render(<Loader />);

    const loader = screen.getByLabelText('Loading node details');
    expect(loader).toHaveAttribute('aria-label', 'Loading node details');
  });
});


