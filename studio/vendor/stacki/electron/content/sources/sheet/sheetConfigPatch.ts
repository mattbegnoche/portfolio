import ts from 'typescript';

import { err, ok, type Result } from '../../../../shared/core/result';
import { SOURCE_LOADER_FILES } from '../../../../shared/properties/cmsSources/sourceKinds';
import type { SheetSourceOptions } from './sheetListing';
import { applyEdits, locate, propertyName } from '../../astroSchemaSyntax';
import { stringText, type ConfigRefusal, type LoaderCall } from '../csvConfigPatch';

export const SHEET_LOADER_FUNCTION = 'sheetLoader';

export function sheetLoaderCall(options: Omit<SheetSourceOptions, 'kind'>): LoaderCall {
  return {
    name: SHEET_LOADER_FUNCTION,
    loaderFile: SOURCE_LOADER_FILES['sheet-link'],
    argumentsText: (quote) => {
      const parts = [`url: ${stringText(options.url, quote)}`, `idColumn: ${stringText(options.idColumn, quote)}`];
      if (options.delimiter !== 'comma') {
        parts.push(`delimiter: ${stringText(options.delimiter, quote)}`);
      }
      if (options.header === 'none') {
        parts.push(`header: ${stringText('none', quote)}`);
      }
      if (options.snapshot !== undefined) {
        parts.push(`snapshot: ${stringText(options.snapshot, quote)}`);
      }
      return `{ ${parts.join(', ')} }`;
    },
  };
}

export function replaceSheetUrl(source: string, collection: string, url: string): Result<string, ConfigRefusal> {
  const located = locate(source, collection);
  if (!located.ok) {
    return err('config-code');
  }
  const { call, file } = located.value;
  const options = sheetLoaderOptions(call);
  const property = options?.properties.find((each) => propertyName(each) === 'url');
  if (property === undefined || !ts.isPropertyAssignment(property) || !ts.isStringLiteralLike(property.initializer)) {
    return err('config-code');
  }
  const literal = property.initializer;
  const quote = file.text.charAt(literal.getStart(file)) === '"' ? '"' : "'";
  return ok(applyEdits(source, [{ start: literal.getStart(file), end: literal.getEnd(), text: stringText(url, quote) }]));
}

function sheetLoaderOptions(call: ts.CallExpression | undefined): ts.ObjectLiteralExpression | undefined {
  const definition = call?.arguments[0];
  if (definition === undefined || !ts.isObjectLiteralExpression(definition)) {
    return undefined;
  }
  const loader = definition.properties.find((property) => propertyName(property) === 'loader');
  if (loader === undefined || !ts.isPropertyAssignment(loader) || !ts.isCallExpression(loader.initializer)) {
    return undefined;
  }
  const callee = loader.initializer.expression;
  const first = loader.initializer.arguments[0];
  if (!ts.isIdentifier(callee) || callee.text !== SHEET_LOADER_FUNCTION || first === undefined || !ts.isObjectLiteralExpression(first)) {
    return undefined;
  }
  return first;
}
