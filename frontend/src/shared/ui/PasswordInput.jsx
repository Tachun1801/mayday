import { useState } from 'react'

export function PasswordInput({
  id,
  name,
  value,
  defaultValue,
  onChange,
  autoComplete,
  placeholder,
  required = false,
  disabled = false,
  ariaDescribedBy,
}) {
  const [visible, setVisible] = useState(false)
  const inputProps = {
    id,
    name,
    type: visible ? 'text' : 'password',
    autoComplete,
    placeholder,
    required,
    disabled,
    'aria-describedby': ariaDescribedBy,
  }
  if (value !== undefined) inputProps.value = value
  else if (defaultValue !== undefined) inputProps.defaultValue = defaultValue
  if (onChange) inputProps.onChange = onChange

  return (
    <div className="password-input-wrap">
      <input {...inputProps} />
      <button
        type="button"
        className="secondary password-toggle-btn"
        aria-pressed={visible}
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        disabled={disabled}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? 'Ẩn' : 'Hiện'}
      </button>
    </div>
  )
}
