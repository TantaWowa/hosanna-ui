import { useEffect, useState, type FC } from 'react';

interface CustomCheckboxProps {
  value: boolean;
  field: string;
  onChange: (field: string, value: boolean) => void;
}

const CustomCheckbox: FC<CustomCheckboxProps> = ({ value, field, onChange }) => {
  const [checkboxValue, setCheckboxValue] = useState<boolean>(value);

  useEffect(() => {
    setCheckboxValue(value);
  }, [value]);

  const handleBooleanChange = (checked: boolean) => {
    setCheckboxValue(checked);
    onChange(field, checked);
  };

  return (
    <input
      key={`${field}-${checkboxValue}`}
      type="checkbox"
      name={field}
      id={field}
      checked={checkboxValue}
      onChange={(e) => handleBooleanChange(Boolean(e.target.checked))}
      className="w-4 h-4 cursor-pointer"
    />
  );
};

export default CustomCheckbox;
