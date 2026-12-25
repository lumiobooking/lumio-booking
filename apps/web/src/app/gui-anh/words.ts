/**
 * rt675 — the words of the counter QR page and of its printed sheet, in the language of the shop's market (the owner's
 * rule: a shop in the US, Canada or Australia reads English, French in Québec; Vietnamese only in Vietnam). One
 * language per page, never two mixed.
 */
export type DropLang = 'vi' | 'en' | 'fr';
export const dropLang = (v: unknown): DropLang => (v === 'en' || v === 'fr' ? v : 'vi');

export const DROP_WORDS: Record<DropLang, {
  title: string; lead: string; choose: string; more: string; sending: string; sent: (n: number) => string; failed: string;
  tipsTitle: string; tips: string[];
  sheetTitle: string; step1: string; step2: string; step3: string; face: string; why: string; print: string; printHint: string;
}> = {
  vi: {
    title: 'Gửi ảnh vừa làm xong', lead: 'Chụp phần việc vừa làm xong rồi chọn ảnh ở đây. Lumio lo phần còn lại.',
    choose: 'Chọn ảnh', more: 'Gửi thêm ảnh', sending: 'Đang gửi…', sent: (n) => `Đã gửi ${n} ảnh. Cảm ơn bạn!`, failed: 'Chưa gửi được ảnh. Thử lại giúp nhé.',
    tipsTitle: 'Ảnh đẹp chỉ cần 3 điều', tips: ['Chụp gần, đủ sáng, nền gọn.', 'Không cần chỉnh sửa, không cần viết gì.', 'Ảnh có mặt khách: hỏi khách trước khi gửi.'],
    sheetTitle: 'Làm xong, quét mã, gửi ảnh', step1: 'Chụp ảnh phần việc vừa làm xong', step2: 'Quét mã này bằng camera điện thoại', step3: 'Chọn ảnh và gửi. Không cần đăng nhập',
    face: 'Ảnh có mặt khách: hỏi khách trước khi gửi.', why: 'Ảnh được dùng để đăng bài cho tiệm.',
    print: 'In tờ này', printHint: 'Bấm "In tờ này", in một bản và dán ở quầy hoặc khu làm việc của thợ.',
  },
  en: {
    title: 'Send the photo you just took', lead: 'Take a photo of the work you just finished and choose it here. Lumio does the rest.',
    choose: 'Choose photos', more: 'Send more photos', sending: 'Sending…', sent: (n) => `${n} ${n === 1 ? 'photo' : 'photos'} sent. Thank you!`, failed: 'The photo did not go through. Please try again.',
    tipsTitle: 'A good photo needs 3 things', tips: ['Close up, good light, a tidy background.', 'No editing and nothing to write.', 'A customer\'s face in the photo: ask them first.'],
    sheetTitle: 'Finished? Scan and send the photo', step1: 'Take a photo of the work you just finished', step2: 'Scan this code with your phone camera', step3: 'Choose the photo and send. No login needed',
    face: 'A customer\'s face in the photo: ask them first.', why: 'Photos are used for the shop\'s posts.',
    print: 'Print this sheet', printHint: 'Press "Print this sheet", print one copy and put it at the front desk or the work area.',
  },
  fr: {
    title: 'Envoyez la photo que vous venez de prendre', lead: 'Prenez en photo le travail que vous venez de terminer et choisissez-la ici. Lumio s\'occupe du reste.',
    choose: 'Choisir des photos', more: 'Envoyer d\'autres photos', sending: 'Envoi…', sent: (n) => `${n} ${n === 1 ? 'photo envoyée' : 'photos envoyées'}. Merci !`, failed: 'La photo n\'est pas partie. Réessayez.',
    tipsTitle: 'Une bonne photo, c\'est 3 choses', tips: ['De près, bien éclairée, fond dégagé.', 'Aucune retouche, rien à écrire.', 'Visage d\'un client sur la photo : demandez-lui d\'abord.'],
    sheetTitle: 'Terminé ? Scannez et envoyez la photo', step1: 'Prenez en photo le travail terminé', step2: 'Scannez ce code avec l\'appareil photo du téléphone', step3: 'Choisissez la photo et envoyez. Sans connexion',
    face: 'Visage d\'un client sur la photo : demandez-lui d\'abord.', why: 'Les photos servent aux publications du commerce.',
    print: 'Imprimer cette feuille', printHint: 'Appuyez sur « Imprimer cette feuille », imprimez un exemplaire et placez-le à l\'accueil ou au poste de travail.',
  },
};
