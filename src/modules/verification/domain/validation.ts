import { FACULTIES, RULES, type Faculty, type NameStyle } from './config.ts';

export interface FormInput {
  albumNumber: string;
  fullName: string;
  email: string;
  faculty: string;
  nameStyle: string;
}

export interface ValidForm {
  albumNumber: string;
  fullName: string;
  email: string;
  faculty: Faculty;
  nameStyle: NameStyle;
}

export type FormError = 'ALBUM' | 'NAME' | 'EMAIL' | 'FACULTY' | 'NAME_STYLE';

const NAME_PART = /^\p{L}+(?:['’-]\p{L}+)*$/u;

export function validateForm(input: FormInput): { ok: true; value: ValidForm } | { ok: false; errors: FormError[] } {
  const albumNumber = input.albumNumber.trim();
  const fullName = input.fullName.normalize('NFC').trim().replace(/\s+/g, ' ');
  const email = input.email.trim().toLowerCase();
  const faculty = FACULTIES.find((f) => f === input.faculty);

  const nameStyle = (['full', 'short'] as const).find((s) => s === input.nameStyle);

  const errors: FormError[] = [];
  if (!RULES.albumPattern.test(albumNumber)) errors.push('ALBUM');
  const parts = fullName.split(' ');
  if (fullName.length > 80 || parts.length < 2 || !parts.every((p) => NAME_PART.test(p))) errors.push('NAME');
  if (email !== `${albumNumber}@${RULES.emailDomain}`) errors.push('EMAIL');
  if (!faculty) errors.push('FACULTY');

  if (!nameStyle) errors.push('NAME_STYLE');

  if (errors.length > 0 || !faculty || !nameStyle) return { ok: false, errors };
  return { ok: true, value: { albumNumber, fullName, email, faculty, nameStyle } };
}
