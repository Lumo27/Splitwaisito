import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'

import { auth, MODO_SEEDS } from './firebase'
import { getUsuarioPerfil, upsertUsuarioPerfil } from './firestore'
import {
  seedCerrarSesion,
  seedIniciarSesion,
  seedSuscribirSesion,
} from './seedBackend'

export type UsuarioAuth = Pick<
  User,
  'uid' | 'displayName' | 'email' | 'photoURL'
>

// Al crear una cuenta, Firebase avisa la sesión nueva antes de que se guarde el
// perfil. Se espera ese guardado para no mostrar el e-mail en lugar del nombre.
let registroEnCurso: Promise<unknown> | null = null

// En web el login abre el popup de Google (signInWithPopup), que no existe en
// React Native. Acá el token de Google lo consigue la pantalla de login con la
// librería nativa de Google, y Firebase inicia sesión con esa credencial.
export async function signInWithGoogleIdToken(
  idToken: string,
): Promise<{ user: UsuarioAuth }> {
  if (!auth) {
    throw new Error('Firebase no configurado aún.')
  }

  const result = await signInWithCredential(
    auth,
    GoogleAuthProvider.credential(idToken),
  )
  const usuario = result.user

  // Solo la primera vez: si no, cada ingreso borraría el alias y el nombre.
  if (!(await getUsuarioPerfil(usuario.uid))) {
    await upsertUsuarioPerfil({
      id: usuario.uid,
      nombre: usuario.displayName || 'Usuario Google',
      email: usuario.email || 'google@usuario.com',
      alias: '',
      fotoUrl: usuario.photoURL || null,
    })
  }

  return result
}

// Modo demo: entra con el usuario de ejemplo, sin Google ni Firebase.
export function signInDemo(): { user: UsuarioAuth } {
  return { user: seedIniciarSesion() }
}

export function subscribeToAuthChanges(
  onUser: (usuario: UsuarioAuth | null) => void,
) {
  if (MODO_SEEDS) {
    return seedSuscribirSesion(onUser)
  }

  if (!auth) {
    onUser(null)
    return () => undefined
  }

  const sesion = auth
  return onAuthStateChanged(sesion, (usuario) => {
    if (!registroEnCurso) {
      onUser(usuario)
      return
    }
    void registroEnCurso
      .catch(() => undefined)
      .then(() => onUser(sesion.currentUser))
  })
}

export function signOutUser() {
  if (MODO_SEEDS) {
    seedCerrarSesion()
    return Promise.resolve()
  }

  if (!auth) {
    return Promise.resolve()
  }

  return signOut(auth)
}

export async function signInWithEmail(email: string, password: string) {
  if (!auth || MODO_SEEDS) throw new Error('Firebase no configurado.')
  return signInWithEmailAndPassword(auth, email.trim(), password)
}

export async function sendPasswordReset(email: string) {
  if (!auth || MODO_SEEDS) throw new Error('Firebase no configurado.')
  return sendPasswordResetEmail(auth, email.trim())
}

async function crearCuenta(
  email: string,
  password: string,
  nombre?: string,
) {
  if (!auth || MODO_SEEDS) throw new Error('Firebase no configurado.')
  const cred = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password,
  )
  const usuario = cred.user
  const nombreFinal = nombre?.trim() || email.split('@')[0]
  await upsertUsuarioPerfil({
    id: usuario.uid,
    nombre: nombreFinal,
    email: usuario.email || email.trim(),
    alias: '',
    fotoUrl: null,
  })
  return cred
}

export async function signUpWithEmail(
  email: string,
  password: string,
  nombre?: string,
) {
  const registro = crearCuenta(email, password, nombre)
  registroEnCurso = registro
  try {
    return await registro
  } finally {
    if (registroEnCurso === registro) registroEnCurso = null
  }
}
