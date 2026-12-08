import { remoteDocument } from '../../../../ipc/remoteSource';
import type { RemoteValue } from '../../../../../shared/properties/cmsRemoteSchema';
import { DOCUMENTS, documentKey } from '../../remoteCmsCache';
import { FieldChecksContext, Loading, useRemote } from '../../remoteCmsShared';
import { RemoteField } from '../../RemoteField';
import { useEditContext } from '../../RemoteItemFields';

export function RemoteCellEditor(props: {
  readonly projectPath: string;
  readonly connectionId: string;
  readonly id: string;
  readonly field: string;
  readonly enforced: boolean;
  readonly value: RemoteValue | undefined;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const { projectPath, connectionId, id } = props;
  const { result, retry } = useRemote(DOCUMENTS, documentKey(connectionId, id), () => remoteDocument(projectPath, connectionId, id));
  const context = useEditContext(projectPath, connectionId, result?.ok === true ? result.value : undefined);
  return (
    <Loading result={result} retry={retry}>
      {(document) => {
        const field = document.fields.find((candidate) => candidate.name === props.field);
        if (field === undefined) {
          return undefined;
        }
        return (
          <FieldChecksContext.Provider value="shown">
            <RemoteField key={`${document.id}:${field.name}`} field={field} value={props.value} context={context} onChange={props.onChange} />
          </FieldChecksContext.Provider>
        );
      }}
    </Loading>
  );
}
