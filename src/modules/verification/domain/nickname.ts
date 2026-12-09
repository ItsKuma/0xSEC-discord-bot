import { RULES, type NameStyle } from './config.ts';

export function displayName(fullName: string, style: NameStyle): string {
  if (style === 'full') return toNickname(fullName);
  const parts = fullName.split(' ');
  const last = parts.pop() ?? '';
  if (parts.length === 0) return toNickname(last);
  return toNickname(`${parts.join(' ')} ${last.charAt(0)}.`);
}

export function toNickname(fullName: string, max: number = RULES.maxNicknameLength): string {
  if (fullName.length <= max) return fullName;
  const [first = '', ...rest] = fullName.split(' ');
  const short = `${first.charAt(0)}. ${rest.join(' ')}`;
  return short.length <= max ? short : short.slice(0, max).trimEnd();
}
