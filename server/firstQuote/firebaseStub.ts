// O código da calculadora empacotado para o servidor NUNCA deve usar o Firebase
// do navegador. Se usar, falha aqui (e o lead fica para a tela, como antes).
const fail = () => {
  throw new Error('firebase do navegador não existe no servidor');
};
export const initializeApp = fail;
export const getApps = () => [];
export const getApp = fail;
export const getAuth = fail;
export const getFirestore = fail;
export default {};
