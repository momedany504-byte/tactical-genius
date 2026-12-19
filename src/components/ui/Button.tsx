import type { ButtonHTMLAttributes } from 'react'
import { Children } from 'react'
import { useLanguage } from '@/services/localization'
import { getButtonClassName } from './buttonStyles'
import type { ButtonSize, ButtonVariant } from './buttonStyles'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  const { t } = useLanguage()
  return <button type={type} className={getButtonClassName({ variant, size, className })} {...props}>{Children.map(props.children, (child) => typeof child === 'string' ? t(child) : child)}</button>
}
