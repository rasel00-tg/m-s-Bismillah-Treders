import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyD9Ms9jl9JIGgUX1xRKZwYYGP5zoJzM3o4',
  authDomain: 'ms-bismillah-traders.firebaseapp.com',
  projectId: 'ms-bismillah-traders',
  storageBucket: 'ms-bismillah-traders.firebasestorage.app',
  messagingSenderId: '496706800387',
  appId: '1:496706800387:web:399e8781ef0cf29d863736',
  measurementId: 'G-KML63C90EN',
};

const app = initializeApp(firebaseConfig);

function initFirestoreInstance() {
  if (typeof window === 'undefined') {
    return getFirestore(app);
  }
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    return getFirestore(app);
  }
}

const db = initFirestoreInstance();
const auth = getAuth(app);
const analytics = null;

export { app, db, auth, analytics };
