
import { tableFormat } from './csv';

const tsv = tableFormat('tab');
const parseData = tsv.parseData;
const applyEdits = tsv.applyEdits;
const DELETE = tsv.DELETE;

export { parseData, applyEdits, DELETE };
