// Witnesses: the private inputs each circuit asks the prover for. They read only the caller's own private
// state and never leave the device that proves.
//
// Humans:   adminSecret (operator only), userSecret (the person's stamp secret).
// QuestApp: ownerSecret (room owner only), userSecret, memberPath (the stamp's path in the Humans tree),
//           questCode / codeSiblings / codeIsRight (the room's one-time code and its path in the code tree).

const need = (v: Uint8Array | undefined, n: string) => {
  if (!v) throw new Error(`no ${n} in private state`);
  return v;
};
export const humansWitnesses = {
  adminSecret: ({ privateState }: any) => [privateState, need(privateState.adminSecret, 'adminSecret')],
  userSecret: ({ privateState }: any) => [privateState, need(privateState.userSecret, 'userSecret')],
};
export const appWitnesses = {
  ownerSecret: ({ privateState }: any) => [privateState, need(privateState.ownerSecret, 'ownerSecret')],
  userSecret: humansWitnesses.userSecret,
  memberPath: ({ privateState }: any) => {
    if (!privateState.path) throw new Error('no member path in private state');
    return [privateState, privateState.path];
  },
  questCode: ({ privateState }: any) => [privateState, needVoucher(privateState).code],
  codeSiblings: ({ privateState }: any) => [privateState, needVoucher(privateState).siblings],
  codeIsRight: ({ privateState }: any) => [privateState, needVoucher(privateState).isRight],
};
function needVoucher(ps: any) { if (!ps.voucher) throw new Error('no quest code in private state'); return ps.voucher; }

