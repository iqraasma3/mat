// كل ما يخص الهوية في مكان واحد — غيّر الاسم هنا فقط
export const BRAND = {
  name: 'مات',
  latin: 'mat',
  tagline: 'شطرنج',
  version: '1.0.0',
  url: '',
};

export const LEVELS = [
  { name: 'مبتدئ', skill: 0, depth: 1, movetime: 120, multipv: 6, random: 0.9 },
  { name: 'سهل', skill: 4, depth: 2, movetime: 220, multipv: 4, random: 0.6 },
  { name: 'متوسط', skill: 9, depth: 6, movetime: 420, multipv: 3, random: 0.25 },
  { name: 'صعب', skill: 14, depth: 10, movetime: 800, multipv: 1, random: 0 },
  { name: 'خبير', skill: 20, depth: 16, movetime: 1400, multipv: 1, random: 0 },
];
