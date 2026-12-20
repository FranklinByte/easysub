import clsx, { type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** 拼接 class，并让后面的 Tailwind 类覆盖前面同属性的类（组件的 className 才能真正覆盖默认样式） */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
