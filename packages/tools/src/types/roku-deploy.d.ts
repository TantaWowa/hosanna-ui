declare module 'roku-deploy' {
  export function rekeyDevice(options: {
    host: string;
    password: string;
    signingPassword: string;
    devId: string;
    rekeySignedPackage: string;
  }): Promise<void>;

  type DeployClient = import('roku-deploy/dist/RokuDeploy').RokuDeploy;
  export type RokuDeployOptions = import('roku-deploy/dist/RokuDeployOptions').RokuDeployOptions;
  export const deploy: DeployClient['deploy'];
  export const publish: DeployClient['publish'];
  export const deleteInstalledChannel: DeployClient['deleteInstalledChannel'];

  export function deployAndSignPackage(options: {
    host: string;
    password: string;
    signingCert: string;
    signingPassword: string;
    devId: string;
    rootDir: string;
    outDir: string;
    outFile: string;
    incrementBuildNumber?: boolean;
    files?: RokuDeployOptions['files'];
  }): Promise<string>;
}


