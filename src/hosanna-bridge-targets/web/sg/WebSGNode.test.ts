/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { describe, beforeEach, it, expect, beforeAll } from 'vitest';
import { WebSGNode } from './WebSGNode';
import jest from 'jest-mock';
import { IROSGNodeEvent } from '../../common/sg-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { createWebTaskGlobalAA, runWithGlobalAA } from './sg-global-functions-web';

describe('WebSGNode', () => {
  let node: WebSGNode;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
      },
    });

    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    node = new WebSGNode();
  });

  // removed out-of-date constructor test
  describe('children', () => {
    it('should append and remove children correctly', () => {
      const child = new WebSGNode();
      node.appendChild(child);
      expect(node.children.length).toBe(1);
      expect(node.children[0]).toBe(child);

      node.removeChild(child);
      expect(node.children.length).toBe(0);
    });
  });

  describe('fields', () => {
    it('should count custom fields correctly', () => {
      node.addField('field1', 'string', false);
      node.addField('field2', 'string', false);
      expect(node.Count()).toBe(2);
    });

    it('should check existence of custom fields correctly', () => {
      node.addField('field1', 'string', false);
      expect(node.DoesExist('field1')).toBe(true);
      expect(node.DoesExist('field2')).toBe(false);
    });

    it('should add and get custom fields correctly', () => {
      node.addField('field1', 'string', false);
      node.setField('field1', 'value1');
      expect(node.getField('field1')).toBe('value1');
    });

    it('should remove custom fields correctly', () => {
      node.addField('field1', 'string', false);
      node.removeField('field1');
      expect(node.hasField('field1')).toBe(false);
    });

    it('should add or replace a field value with AddReplace', () => {
      jest.spyOn(node['nodeFieldObserverManager'], 'notifyChange');
      node.AddReplace('key1', 'value1');
      expect(node.Lookup('key1')).toBe('value1');

      node.AddReplace('key1', 'value2');
      expect(node.Lookup('key1')).toBe('value2');
    });

    it('should notify observers if value changes with AddReplace', () => {
      const spy = jest.spyOn(node['nodeFieldObserverManager'], 'notifyChange');
      node.AddReplace('key1', 'value1');
      node.AddReplace('key1', 'value2');
      expect(spy).toHaveBeenCalledWith('key1', 'value2');
      spy.mockRestore();
    });

    it('should clear all fields with Clear', () => {
      node.AddReplace('key1', 'value1');
      node.Clear();
      expect(node.Count()).toBe(0);
    });

    it('should count the number of fields with Count', () => {
      node.AddReplace('key1', 'value1');
      node.AddReplace('key2', 'value2');
      expect(node.Count()).toBe(2);
    });

    it('should delete a key and return true if key exists with Delete', () => {
      node.AddReplace('key1', 'value1');
      expect(node.Delete('key1')).toBe(true);
      expect(node.DoesExist('key1')).toBe(false);
    });

    it('should return false with Delete if key does not exist', () => {
      expect(node.Delete('key1')).toBe(false);
    });

    it('should check if a key exists with DoesExist', () => {
      node.AddReplace('key1', 'value1');
      expect(node.DoesExist('key1')).toBe(true);
      expect(node.DoesExist('key2')).toBe(false);
    });

    it('should return all items with Items', () => {
      node.AddReplace('key1', 'value1');
      node.AddReplace('key2', 'value2');
      const items = Array.from(node.Items());
      expect(items).toEqual([
        ['key1', 'value1'],
        ['key2', 'value2'],
      ]);
    });

    it('should return all keys with Keys', () => {
      node.AddReplace('key1', 'value1');
      node.AddReplace('key2', 'value2');
      const keys = Array.from(node.Keys());
      expect(keys).toEqual(['key1', 'key2']);
    });

    it('should lookup a value by key with Lookup', () => {
      node.AddReplace('key1', 'value1');
      expect(node.Lookup('key1')).toBe('value1');
    });

    it('should return undefined in Lookup if key does not exist', () => {
      expect(node.Lookup('key1')).toBeUndefined();
    });

    it('should lookup a value by key in a case-insensitive manner with LookupCI', () => {
      node.AddReplace('KeyOne', 'value1');
      expect(node.LookupCI('keyone')).toBe('value1');
      expect(node.LookupCI('KEYONE')).toBe('value1');
    });

    it('should return undefined in LookupCI if case-insensitive key does not exist', () => {
      node.AddReplace('key1', 'value1');
      expect(node.LookupCI('key2')).toBeUndefined();
    });

    it('should throw an error when SetModeCaseSensitive is called', () => {
      expect(() => node.SetModeCaseSensitive()).toThrow('Method not implemented.');
    });
  });

  describe('observers', () => {
    it('should add and remove observers correctly', () => {
      node.addField('field1', 'string', false);
      let changeEvent!: IROSGNodeEvent<string>;
      function onField1Change(event: IROSGNodeEvent<string>) {
        changeEvent = event;
      }
      node.observeField('field1', onField1Change, ['info1']);
      node.setField('field1', 'value1');
      expect(changeEvent).toBeDefined();
    });

    it('should notify observers when a field changes', () => {
      node.addField('field1', 'string', false);
      let changeEvent!: IROSGNodeEvent<string>;
      function onField1Change(event: IROSGNodeEvent<string>) {
        changeEvent = event;
      }
      node.id = 'myNode';
      node.observeField('field1', onField1Change, ['info1']);
      node.setField('field1', 'value1');
      expect(changeEvent).toBeDefined();
      expect(changeEvent.getData()).toBe('value1');
      expect(changeEvent.getField()).toBe('field1');
      expect(changeEvent.getNode()).toBe('myNode');
      expect(changeEvent.getRoSGNode()).toBe(node);
    });
    it('should notify observers when a field changes - using generated setter', () => {
      node.addField('field1', 'string', false);
      let changeEvent!: IROSGNodeEvent<string>;
      function onField1Change(event: IROSGNodeEvent<string>) {
        changeEvent = event;
      }
      node.id = 'myNode';
      node.observeField('field1', onField1Change, ['info1']);
      node.field1 = 'value1';
      expect(changeEvent).toBeDefined();
      expect(changeEvent.getData()).toBe('value1');
      expect(changeEvent.getField()).toBe('field1');
      expect(changeEvent.getNode()).toBe('myNode');
      expect(changeEvent.getRoSGNode()).toBe(node);
    });

    it('should invoke function observers in the GlobalAA scope that registered them', () => {
      const renderAA = GetGlobalAA();
      const taskAA = createWebTaskGlobalAA('task-test', renderAA);
      let observedScope: Record<string, unknown> | undefined;

      node.addField('field1', 'string', false);
      node.observeFieldScoped('field1', () => {
        observedScope = GetGlobalAA();
      });

      runWithGlobalAA(taskAA, () => {
        node.setField('field1', 'value1');
      });

      expect(observedScope).toBe(renderAA);
    });
  });

  it('shares launch beacons across Task observers and starts fresh in another app', () => {
    const task = createWebTaskGlobalAA('launch', GetGlobalAA());
    const results: number[] = [];
    node.addField('ready', 'boolean', false);
    runWithGlobalAA(task, () => {
      node.observeFieldScoped('ready', () => {
        const group = new WebSGNode();
        results.push(group.signalBeacon('appdialogcomplete'));
        results.push(group.signalBeacon('AppLaunchComplete'));
      });
    });

    expect(node.signalBeacon(' AppDialogInitiate')).toBe(2);
    expect(node.signalBeacon('AppDialogComplete')).toBe(4);
    expect(node.signalBeacon('APPDIALOGINITIATE')).toBe(0);
    expect(node.signalBeacon('AppDialogComplete')).toBe(0);
    node.setField('ready', true);
    expect(results).toEqual([0, 0]);
    expect(node.signalBeacon('AppLaunchComplete')).toBe(3);
    expect(node.signalBeacon('AppDialogComplete')).toBe(4);
    expect(node.signalBeacon('epglaunchinitiate')).toBe(0);

    runWithGlobalAA({}, () => {
      const fresh = new WebSGNode();
      expect(fresh.signalBeacon('EPGLaunchComplete')).toBe(1);
      expect(fresh.signalBeacon('AppLaunchComplete')).toBe(0);
      expect(fresh.signalBeacon('EPGLaunchComplete')).toBe(4);
    });
    expect(node.signalBeacon('EPGLaunchComplete')).toBe(0);
  });

  describe('focus', () => {
    it('should set and get focus correctly', () => {
      node.setFocus(true);
      expect(node.hasFocus()).toBe(true);

      node.setFocus(false);
      expect(node.hasFocus()).toBe(false);
    });
  });

  describe('debug bounds', () => {
    it('should apply and remove debug bounds correctly', () => {
      //create mock div with jest
      const mockDiv: any = {
        style: {},
      };
      node.div = mockDiv as any;
      node.showDebugBounds(true);
      expect(mockDiv.style.outline).toBe('2px solid rgba(255, 255, 255, 0.7)');

      node.showDebugBounds(false);
      expect(mockDiv.style.outline).toBe('none');
    });
  });

  describe('update method', () => {
    it('should create and update child nodes when "children" field is present', () => {
      const childJson1 = { id: 'child1', subType: 'Group', field1: 'value1' };
      const childJson2 = { id: 'child2', field2: 'value2', subType: 'Group' };
      const fields = { children: [childJson1, childJson2] };

      node.update(fields);

      expect(node.children.length).toBe(2);
      expect(node.children[0].id).toBe('child1');
      expect(node.children[0].getField('field1')).toBeUndefined();
      expect(node.children[1].id).toBe('child2');
      expect(node.children[1].getField('field2')).toBeUndefined();
    });

    it('should not add "subType" or "children" fields to customFields', () => {
      const fields = { subType: 'Group', children: [] };
      node.update(fields);

      expect((node as WebSGNode)['customFields'].hasOwnProperty('subType')).toBe(false);
      expect((node as WebSGNode)['customFields'].hasOwnProperty('children')).toBe(false);
    });

    it('should update fields correctly when addFields is true', () => {
      const fields = { field1: 'value1', field2: 'value2' };
      node.update(fields, true);

      expect(node.getField('field1')).toBe('value1');
      expect(node.getField('field2')).toBe('value2');
    });

    it('should update fields correctly when addFields is missing', () => {
      const fields = { field1: 'value1', field2: 'value2' };
      node.update(fields);

      //these will not be present
      expect(node.getField('field1')).toBeUndefined();
      expect(node.getField('field2')).toBeUndefined();
    });

    it('should not add new fields when addFields is false', () => {
      const fields = { id: 'newId', focusable: false, newField: 'newValue' };
      node.update(fields, false);

      expect(node.id).toBe('newId');
      expect(node.focusable).toBe(false);
      expect(node.getField('newField')).toBeUndefined();
    });

    it('should create and update child nodes when "children" field is present', () => {
      const childJson1 = { id: 'child1', subType: 'Group', field1: 'value1' };
      const childJson2 = { id: 'child2', field2: 'value2', subType: 'Group' };
      const fields = { children: [childJson1, childJson2] };

      node.update(fields, true);

      expect(node.children.length).toBe(2);
      expect(node.children[0].id).toBe('child1');
      expect(node.children[0].getField('field1')).toBe('value1');
      expect(node.children[1].id).toBe('child2');
      expect(node.children[1].getField('field2')).toBe('value2');
    });

    it('should not add "subType" or "children" fields to customFields', () => {
      const fields = { subType: 'Group', children: [] };
      node.update(fields);

      expect((node as WebSGNode)['customFields'].hasOwnProperty('subType')).toBe(false);
      expect((node as WebSGNode)['customFields'].hasOwnProperty('children')).toBe(false);
    });
  });
});
