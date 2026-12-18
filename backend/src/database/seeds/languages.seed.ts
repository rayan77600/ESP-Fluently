import { DataSource } from 'typeorm';
import { Language } from '../../entities/language.entity';

const languages = [
  { name: 'Français', code: 'fr' },
  { name: 'Anglais', code: 'en' },
  { name: 'Espagnol', code: 'es' },
  { name: 'Allemand', code: 'de' },
  { name: 'Italien', code: 'it' },
  { name: 'Portugais', code: 'pt' },
  { name: 'Arabe', code: 'ar' },
  { name: 'Mandarin', code: 'zh' },
  { name: 'Japonais', code: 'ja' },
  { name: 'Coréen', code: 'ko' },
];

export async function seedLanguages(db: DataSource) {
  await db
    .createQueryBuilder()
    .insert()
    .into(Language)
    .values(languages)
    .orIgnore()
    .execute();
}
