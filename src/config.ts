// Edit this file to brand the site for your institution.
export const site = {
  name: 'MCQ Item Analysis',
  org: 'For teachers, trainers and exam writers',
  contactEmail: 'dhanush.v@stjohns.in',
  contactName: 'Dhanush V',
  templateUrl: `${import.meta.env?.BASE_URL ?? '/'}MCQ_Template.xlsx`,
  privacyLine: 'Your Excel file is read inside your browser and is never uploaded.',
  aiEndpoint: import.meta.env?.VITE_AI_ENDPOINT || '/api/ai',
}

