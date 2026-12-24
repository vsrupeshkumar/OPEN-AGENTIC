import { record } from '../../docs/contextcon/run.json';
import { safeDecision, type DecisionOnRecord } from '../meko/record';

/** The sample record: the decisions of a made-up payments team, the ones the recorded court ran on. */
export const SAMPLE = (record as DecisionOnRecord[]).map(safeDecision);
