/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { ConfigurationValidator } from './ConfigurationValidator';
import { IAppPerformanceSettingsJSON, ITaskConfigJson } from '../hosanna-api';
import { JsonData } from '../async/AsyncApi';
/**
 * Canonical "no clipping" rect used by the `nodePoolPristineDefaults['*']`
 * section in the shipped app configs. Duplicated as a test constant so
 * assertions mirror the production JSON value; see
 * `hosanna-ui/assets/meta/app.config.json` and `node-pool-pristine-schema.ts`.
 */
const SG_NO_CLIP_RECT: [number, number, number, number] = [-1000000000, -1000000000, 2147483000, 2147483000];

/**
 * Minimal `nodePoolPristineDefaults` section that satisfies every required
 * field in `node-pool-pristine-schema.ts`. Spread into tests that assert
 * `isValid: true` on `validateAppConfig`; tests focused on other sections
 * should include this helper so the new required section doesn't add
 * unrelated noise to their error counts.
 */
const VALID_NODE_POOL_PRISTINE_DEFAULTS = {
  '*': { clippingRect: SG_NO_CLIP_RECT },
  Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
  Video: {
    audioSelectionPreferences: [],
    subtitleSelectionPreferences: [],
  },
};

describe('ConfigurationValidator', () => {
  const validator = new ConfigurationValidator();

  describe('validateBuildConfig', () => {
    it('reports malformed fields and sections in validation order', () => {
      const result = validator.validateBuildConfig({
        remoteDebug: 'enabled',
        services: [],
        textToSpeech: true,
        device: { forcedDeviceQuality: 2 },
        tasks: { worker: 'one' },
      });
      expect(result).toEqual({
        isValid: false,
        errors: ["'tasks.worker' must be a non-negative integer, got string"],
        warnings: [
          "'remoteDebug.isEnabled' should be a boolean, got undefined",
          "No 'services.baseUrl' specified - API calls may fail",
          "No 'services.baseAuthUrl' specified - authentication may fail",
          "'textToSpeech.showAudioGuidePopup' should be a boolean if specified",
          "'device.forcedDeviceQuality' should be one of: high, medium, low",
        ],
      });
    });

    it('treats null sections like missing ones', () => {
      const absent = validator.validateBuildConfig({});
      expect(validator.validateBuildConfig({
        remoteDebug: null, services: null, textToSpeech: null, device: null, tasks: null,
      })).toEqual(absent);
      expect(absent.errors).toEqual(["Missing required 'remoteDebug' section in build config"]);
      expect(absent.warnings).toEqual(["No 'services' section found - using default service endpoints"]);
    });
  });

  describe('validateAppConfig', () => {
    describe('performance configuration', () => {
      it('should validate valid performance configuration', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: VALID_NODE_POOL_PRISTINE_DEFAULTS,
          performance: {
            low: {
              cellPoolSettings: [
                { styleKey: 'cell1', className: 'CellClass1', count: 5 }
              ],
              instancePoolSettings: [
                { styleKey: 'instance1', className: 'InstanceClass1', count: 3 }
              ],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should validate performance configuration with optional active tier', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: VALID_NODE_POOL_PRISTINE_DEFAULTS,
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            },
            active: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: false,
              forceHDGraphics: false
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should error when low tier is missing', () => {
        const config: JsonData = {
          performance: {
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Missing required 'performance.low' section");
      });

      it('should error when medium tier is missing', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Missing required 'performance.medium' section");
      });

      it('should error when high tier is missing', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Missing required 'performance.high' section");
      });

      it('should error when cellPoolSettings is not an array', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: 'not an array' as any,
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'performance.low.cellPoolSettings' must be an array");
      });

      it('should error when instancePoolSettings is not an array', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: 'not an array' as any,
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'performance.low.instancePoolSettings' must be an array");
      });

      it('should error when cellPoolSettings item is missing styleKey', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [
                { className: 'CellClass1', count: 5 } as any
              ],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes("styleKey") && e.includes("must be a string"))).toBe(true);
      });

      it('should error when cellPoolSettings item is missing className', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [
                { styleKey: 'cell1', count: 5 } as any
              ],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes("className") && e.includes("must be a string"))).toBe(true);
      });

      it('should error when cellPoolSettings item has invalid count', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [
                { styleKey: 'cell1', className: 'CellClass1', count: -1 }
              ],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes("count") && e.includes("must be a non-negative number"))).toBe(true);
      });

      it('should error when animationsEnabled is not a boolean', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: 'true' as any,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'performance.low.animationsEnabled' must be a boolean");
      });

      it('should error when forceHDGraphics is not a boolean', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: 'false' as any
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'performance.low.forceHDGraphics' must be a boolean");
      });

      it('should validate instancePoolSettings items correctly', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: VALID_NODE_POOL_PRISTINE_DEFAULTS,
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [
                { styleKey: 'instance1', className: 'InstanceClass1', count: 3 },
                { styleKey: 'instance2', className: 'InstanceClass2', count: 0 }
              ],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should error when active tier has invalid cellPoolSettings', () => {
        const config: JsonData = {
          performance: {
            low: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            medium: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: false
            },
            high: {
              cellPoolSettings: [],
              instancePoolSettings: [],
              animationsEnabled: true,
              forceHDGraphics: true
            },
            active: {
              cellPoolSettings: 'not an array' as any,
              instancePoolSettings: [],
              animationsEnabled: false,
              forceHDGraphics: false
            }
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'performance.active.cellPoolSettings' must be an array");
      });
    });

    describe('tasks configuration', () => {
      it('keeps validateDebugFlags as an alias of validateBuildConfig', () => {
        const config: JsonData = {
          remoteDebug: { isEnabled: false },
          tasks: { default: 1 },
        };

        expect(validator.validateDebugFlags(config)).toEqual(validator.validateBuildConfig(config));
      });

      it('should validate valid tasks configuration', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: 1,
            analytics: 2,
            storeOnly: 1
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should validate tasks configuration with single pool', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: 1
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should validate tasks configuration with zero count', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: 0,
            analytics: 2
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should error when tasks is not an object', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: 'not an object' as any
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'tasks' must be an object");
      });

      it('should error when tasks is an array', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: [] as any
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'tasks' must be an object");
      });

      it('should error when task count is not a number', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: '1' as any,
            analytics: 2
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes("tasks.default") && e.includes("must be a non-negative integer"))).toBe(true);
      });

      it('should error when task count is negative', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: -1,
            analytics: 2
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes("tasks.default") && e.includes("must be a non-negative integer"))).toBe(true);
      });

      it('should error when task count is not an integer', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: 1.5,
            analytics: 2
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes("tasks.default") && e.includes("must be a non-negative integer"))).toBe(true);
      });

      it('should validate multiple task pools correctly', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: false
          },
          tasks: {
            default: 1,
            analytics: 2,
            storeOnly: 1,
            background: 3,
            network: 4
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });
    });

    describe('remoteDebug.assignPortConnectionTimeoutMs', () => {
      const baseRemoteDebug = {
        isEnabled: true,
        host: 'localhost',
        webAppServerPort: 59151,
        deviceAppServerPort: 59152,
      };

      it('should not warn when assignPortConnectionTimeoutMs is a positive number', () => {
        const config: JsonData = {
          remoteDebug: { ...baseRemoteDebug, assignPortConnectionTimeoutMs: 30000 },
          tasks: { default: 1 },
        };
        const result = validator.validateDebugFlags(config);
        expect(result.warnings.some(w => w.includes('assignPortConnectionTimeoutMs'))).toBe(false);
      });

      it('should warn when assignPortConnectionTimeoutMs is 0', () => {
        const config: JsonData = {
          remoteDebug: { ...baseRemoteDebug, assignPortConnectionTimeoutMs: 0 },
          tasks: { default: 1 },
        };
        const result = validator.validateDebugFlags(config);
        expect(result.warnings).toContain(
          "'remoteDebug.assignPortConnectionTimeoutMs' should be a positive number (ms), or omit to use server default"
        );
      });

      it('should warn when assignPortConnectionTimeoutMs is negative', () => {
        const config: JsonData = {
          remoteDebug: { ...baseRemoteDebug, assignPortConnectionTimeoutMs: -1000 },
          tasks: { default: 1 },
        };
        const result = validator.validateDebugFlags(config);
        expect(result.warnings).toContain(
          "'remoteDebug.assignPortConnectionTimeoutMs' should be a positive number (ms), or omit to use server default"
        );
      });

      it('should warn when assignPortConnectionTimeoutMs is not a number', () => {
        const config: JsonData = {
          remoteDebug: { ...baseRemoteDebug, assignPortConnectionTimeoutMs: '5000' as any },
          tasks: { default: 1 },
        };
        const result = validator.validateDebugFlags(config);
        expect(result.warnings).toContain(
          "'remoteDebug.assignPortConnectionTimeoutMs' should be a positive number (ms), or omit to use server default"
        );
      });

      it('should warn when assignPortConnectionTimeoutMs is NaN', () => {
        const config: JsonData = {
          remoteDebug: { ...baseRemoteDebug, assignPortConnectionTimeoutMs: Number.NaN },
          tasks: { default: 1 },
        };
        const result = validator.validateDebugFlags(config);
        expect(result.warnings).toContain(
          "'remoteDebug.assignPortConnectionTimeoutMs' should be a positive number (ms), or omit to use server default"
        );
      });

      it('should warn when assignPortConnectionTimeoutMs is Infinity', () => {
        const config: JsonData = {
          remoteDebug: { ...baseRemoteDebug, assignPortConnectionTimeoutMs: Number.POSITIVE_INFINITY },
          tasks: { default: 1 },
        };
        const result = validator.validateDebugFlags(config);
        expect(result.warnings).toContain(
          "'remoteDebug.assignPortConnectionTimeoutMs' should be a positive number (ms), or omit to use server default"
        );
      });
    });

    describe('remoteDebug.appName', () => {
      const baseRemoteDebug = {
        isEnabled: true,
        host: 'localhost',
        webAppServerPort: 59151,
        deviceAppServerPort: 59152,
      };

      it('accepts a non-empty debugger app name', () => {
        const result = validator.validateBuildConfig({
          remoteDebug: { ...baseRemoteDebug, appName: 'sample-app' },
        });

        expect(result.warnings).not.toContain("'remoteDebug.appName' should be a non-empty string when specified");
      });

      it('warns when debugger app name is blank', () => {
        const result = validator.validateBuildConfig({
          remoteDebug: { ...baseRemoteDebug, appName: '' },
        });

        expect(result.warnings).toContain("'remoteDebug.appName' should be a non-empty string when specified");
      });
    });

    describe('combined remoteDebug and tasks validation', () => {
      it('should validate both remoteDebug and tasks together', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: true,
            host: 'localhost',
            webAppServerPort: 59151,
            deviceAppServerPort: 59152
          },
          tasks: {
            default: 1,
            analytics: 2
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should collect errors from both remoteDebug and tasks', () => {
        const config: JsonData = {
          remoteDebug: {
            isEnabled: true
          // Missing host
          },
          tasks: {
            default: -1 // Invalid count
          }
        };

        const result = validator.validateDebugFlags(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("'remoteDebug.host' is required when remote debug is enabled");
        expect(result.errors.some(e => e.includes("tasks.default") && e.includes("must be a non-negative integer"))).toBe(true);
      });
    });

    describe('existing validations', () => {
      it('should still validate theme section', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: VALID_NODE_POOL_PRISTINE_DEFAULTS,
          theme: {
            colors: {
              black: '#000000',
              white: '#FFFFFF'
            },
            fonts: {}
          }
        };

        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(true);
      });

      it('should still warn about missing theme', () => {
        const config: JsonData = {};

        const result = validator.validateAppConfig(config);
        expect(result.warnings).toContain("No 'theme' section found - UI may not render correctly");
      });
    });

    describe('nodePoolPristineDefaults configuration', () => {
      it('errors when the section is missing entirely', () => {
        const result = validator.validateAppConfig({} as JsonData);
        expect(result.isValid).toBe(false);
        expect(
          result.errors.some((e) => e.includes("Missing required 'nodePoolPristineDefaults' section"))
        ).toBe(true);
      });

      it('errors when the section is not an object', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: [] as any,
        };
        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(
          "'nodePoolPristineDefaults' must be an object keyed by SG subtype (or '*')"
        );
      });

      it("errors when the '*' wildcard bucket is missing", () => {
        const config: JsonData = {
          nodePoolPristineDefaults: {
            Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
            Video: {
              audioSelectionPreferences: [],
              subtitleSelectionPreferences: [],
            },
          } as any,
        };
        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(
          result.errors.some((e) => e.includes("Missing required bucket 'nodePoolPristineDefaults.*'"))
        ).toBe(true);
      });

      it('errors when a required subtype bucket is missing', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: {
            '*': { clippingRect: SG_NO_CLIP_RECT },
            Video: {
              audioSelectionPreferences: [],
              subtitleSelectionPreferences: [],
            },
          } as any,
        };
        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(
          result.errors.some((e) => e.includes("Missing required bucket 'nodePoolPristineDefaults.Poster'"))
        ).toBe(true);
      });

      it("errors when a required field is missing inside the '*' bucket", () => {
        const config: JsonData = {
          nodePoolPristineDefaults: {
            '*': {},
            Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
            Video: {
              audioSelectionPreferences: [],
              subtitleSelectionPreferences: [],
            },
          } as any,
        };
        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(
          result.errors.some((e) =>
            e.includes("Missing required field 'nodePoolPristineDefaults.*.clippingRect'")
          )
        ).toBe(true);
      });

      it('errors when a required field is missing inside a required subtype bucket', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: {
            '*': { clippingRect: SG_NO_CLIP_RECT },
            Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
            Video: {
              audioSelectionPreferences: [],
            },
          } as any,
        };
        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(
          result.errors.some((e) =>
            e.includes("Missing required field 'nodePoolPristineDefaults.Video.subtitleSelectionPreferences'")
          )
        ).toBe(true);
      });

      it('errors when a bucket value is not an object', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: {
            '*': 'not an object',
            Poster: { bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 } },
            Video: {
              audioSelectionPreferences: [],
              subtitleSelectionPreferences: [],
            },
          } as any,
        };
        const result = validator.validateAppConfig(config);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain(
          "'nodePoolPristineDefaults.*' must be an object mapping field names to pristine values"
        );
      });

      it('passes when every required bucket and field is present', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: VALID_NODE_POOL_PRISTINE_DEFAULTS as any,
        };
        const result = validator.validateAppConfig(config);
        expect(
          result.errors.filter((e) => e.toLowerCase().includes('nodepoolpristinedefaults')),
        ).toHaveLength(0);
      });

      it('tolerates unknown subtype buckets and extra fields so apps can add reset entries freely', () => {
        const config: JsonData = {
          nodePoolPristineDefaults: {
            ...VALID_NODE_POOL_PRISTINE_DEFAULTS,
            '*': {
              ...VALID_NODE_POOL_PRISTINE_DEFAULTS['*'],
              extraField: 'extra',
            },
            CustomSubtype: { someField: 1 },
          } as any,
        };
        const result = validator.validateAppConfig(config);
        expect(
          result.errors.filter((e) => e.toLowerCase().includes('nodepoolpristinedefaults')),
        ).toHaveLength(0);
      });
    });
  });
});
