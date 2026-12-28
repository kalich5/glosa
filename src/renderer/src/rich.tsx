import { Fragment, type ReactNode } from 'react'
import { __ } from '@shared/i18n'

/** Translated sentence with inline elements; tag number 1 is rendered by the first function. */
export function rich(msg: string, tags: ((children: ReactNode) => ReactNode)[], ...args: (string | number | undefined)[]): ReactNode {
  // "<" in the values must not be read as a tag.
  const text = __(msg, ...args.map((a) => String(a ?? '').replace(/</g, '\u0001')))
  return text.split(/(<\d+>.*?<\/\d+>)/s).map((part, i) => {
    const m = part.match(/^<(\d+)>(.*)<\/\1>$/s)
    const inner = (m ? m[2] : part).replace(/\u0001/g, '<')
    return <Fragment key={i}>{m && tags[Number(m[1]) - 1] ? tags[Number(m[1]) - 1](inner) : inner}</Fragment>
  })
}
