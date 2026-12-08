
import { useRef } from 'react';
import { PropValuePolicyContext } from './propValuePolicy';
import type { PropValues } from './propRules';
import { SoundHere } from '../../ui/soundScope';
import type { PropsPanelProps, ElementPropsPanelProps } from './propsPanelTypes';
import { panelDataContext } from './SourcePanels';
import { useElementProps } from './elementState';
import PropField from './PropField';
import type { ValueChange } from './bindingTypes';

export function ImagePropFields(
  props: Omit<PropsPanelProps, 'node'> & { readonly node: ElementPropsPanelProps['node']; readonly fieldNames: readonly string[] },
) {
  const stashRef = useRef(new Map<string, PropValues>());
  return (
    <PropValuePolicyContext.Provider value={props.valuePolicy ?? 'instance'}>
      <ImagePropFieldsView {...props} dataContext={panelDataContext(props)} stashRef={stashRef} />
    </PropValuePolicyContext.Provider>
  );
}

function ImagePropFieldsView(props: ElementPropsPanelProps & { readonly fieldNames: readonly string[] }) {
  const state = useElementProps(props);
  const { node, schema, slotOptions, projectClasses, loopContext, bindContext, linkContext, dataContext, appliesNow, branchDefault, narrowOptions } = state;
  const { setPropCascading, assetContext, onSetProp } = state;
  return (
    <SoundHere>
      <div className="canvas-image-fields" ref={state.rootRef}>
        {props.fieldNames.map((name) => {
          const field = schema.find((candidate) => candidate.name === name);
          if (field !== undefined && !appliesNow(field)) {
            return undefined;
          }
          const onChange: ValueChange =
            field === undefined ? (next, immediate) => onSetProp(name, next, immediate) : (next, immediate) => setPropCascading(name, next, immediate);
          return (
            <PropField
              key={name}
              nodeKey={node.id}
              bindContext={bindContext || loopContext}
              field={field === undefined ? { name, type: 'other' } : narrowOptions(field)}
              branchDefault={branchDefault(name)}
              value={node.props?.[name]}
              spread={state.spreads.field(name)}
              slotOptions={slotOptions}
              projectClasses={projectClasses}
              assetContext={assetContext}
              linkContext={linkContext}
              dataContext={dataContext}
              onChange={onChange}
            />
          );
        })}
      </div>
    </SoundHere>
  );
}
