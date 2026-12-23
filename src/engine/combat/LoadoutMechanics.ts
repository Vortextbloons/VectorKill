/**
 * Backward-compatible barrel for the split loadout mechanics modules.
 * New code should import from the specific module under ./mechanics/.
 */
export { recordShadowEchoAction, updateShadowEchoes } from './mechanics/shadowEcho';
export { updateWhiplashAndSlipknot, updateGaleShurikenCurve } from './mechanics/galeShuriken';
export {
  handleSpiritRepeaterHit,
  triggerSpiritRupture,
  handleSpiritRepeaterKill,
  detonateAutoFuseBolts,
} from './mechanics/spiritRepeater';
export { handleCryoSinkKill, checkCryoThresholdCross } from './mechanics/cryoSink';
export { updatePrismConduits, triggerPrismConduitProc, tryPrismCageBounce } from './mechanics/prismConduits';
export { detonateMoltenPuddles, updateAltWorldEntities, snapWireAnchor } from './mechanics/altWorldEntities';
