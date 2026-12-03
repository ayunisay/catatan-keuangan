// Konfigurasi Firebase untuk sinkron antar perangkat.
// Ambil dari: Firebase console → Project settings (⚙) → Your apps → Web app (</>) → "SDK setup and configuration" → Config.
// Nilai ini memang aman ada di kode publik; yang menjaga data adalah Firestore Security Rules (lihat firestore.rules).
// Biarkan null kalau tidak mau pakai sinkron: app tetap jalan 100% offline seperti biasa.
export const firebaseConfig = {
  apiKey: 'AIzaSyDzzkGD8KVe7oVuQqlszRDxsX_MkMp6Tlg',
  authDomain: 'keuangan-meaw.firebaseapp.com',
  projectId: 'keuangan-meaw',
  storageBucket: 'keuangan-meaw.firebasestorage.app',
  messagingSenderId: '1070204496126',
  appId: '1:1070204496126:web:31f79c0732ded66072ddaf',
};
