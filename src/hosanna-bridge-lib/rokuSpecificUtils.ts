
//TODO: The calls to the roku channel store should be moved into Device-Level services, which work without forcing developers
// to use the Roku-specific APIs directly. This is a temporary solution to get through certification on Roku.

import { IROSGNodeEvent, ISGNChannelStore, ISGNChannelStoreChannelCred, ISGNChannelStoreStoreChannelCredDataStatus, ISGNContentNode, SGNChannelStoreCommands, SGRequestForInformationContextType } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HsPromise } from "@hs-src/hosanna-bridge-core/Promises";

// Follow this up with Tantawowa Ltd, later.
export function showRFIScreen<T>(context = SGRequestForInformationContextType.SignIn, requestedUserData: string = 'email'): HsPromise<T> {
  return new HsPromise<T>((resolve) => {
    const channelStore = CreateObject<ISGNChannelStore>('roSGNode', 'ChannelStore');
    const requestInfo = CreateObject<ISGNContentNode>("roSGNode", "ContentNode")
    requestInfo.addFields({ context: context })
    channelStore.setFields({
      requestedUserDataInfo: requestInfo,
      requestedUserData: requestedUserData,
    });

    channelStore.observeFieldScoped('userData', () => {
      const userData = channelStore.userData;
      channelStore.unobserveFieldScoped('userData');
      console.info('User data received from ChannelStore:', userData);
      resolve(userData as T);
    });
    channelStore.command = SGNChannelStoreCommands.GetUserData;
  })
}

export function storeLoginCredentialsOnRokuChannelStore(data: JsonData): HsPromise<boolean> {
  console.info('Storing user data on Roku ChannelStore:', data);

  return new HsPromise<boolean>((resolve) => {
    const channelStore = CreateObject<ISGNChannelStore>('roSGNode', 'ChannelStore');

    channelStore.observeFieldScoped('storeChannelCredDataStatus', (event: IROSGNodeEvent<ISGNChannelStoreStoreChannelCredDataStatus>) => {
      channelStore.unobserveFieldScoped('storeChannelCredDataStatus');
      console.info('User data received from ChannelStore during StoreChannelCredData: ', channelStore);
      if (event.getData().status === 0) {
        console.info('Channel credentials stored successfully');
        resolve(true);
      } else {
        console.error('Failed to store channel credentials:', event.getData().status);
        resolve(false);
      }
    });
    channelStore.channelCredData = JSON.stringify(data);
    channelStore.command = SGNChannelStoreCommands.StoreChannelCredData;
  })
}

export interface IChannelStoreCredentialError {
  reason: 'request_failed' | 'invalid_response' | 'invalid_credentials';
  status?: number;
  errorCode?: string;
}

export function retrieveLoginCredentialsFromRokuChannelStore<T = JsonData>(): HsPromise<T | undefined> {
  return new HsPromise<T | undefined>((resolve, reject) => {
    const channelStore = CreateObject<ISGNChannelStore>('roSGNode', 'ChannelStore');
    channelStore.observeFieldScoped('channelCred', (event: IROSGNodeEvent<ISGNChannelStoreChannelCred>) => {
      channelStore.unobserveFieldScoped('channelCred');
      const channelCred = event.getData();
      if (!channelCred || channelCred.status !== 0) {
        const failure: IChannelStoreCredentialError = { reason: 'request_failed' };
        if (typeof channelCred?.status === 'number') failure.status = channelCred.status;
        // Roku describes errorCode as free text. Only numeric codes are safe diagnostics.
        if (typeof channelCred?.errorCode === 'string' && /^[0-9]{1,6}$/.test(channelCred.errorCode)) failure.errorCode = channelCred.errorCode;
        reject(failure);
        return;
      }
      let data: JsonData;
      try {
        data = JSON.parse(channelCred.json);
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          reject({ reason: 'invalid_response', status: 0 } as IChannelStoreCredentialError);
          return;
        }
      } catch {
        reject({ reason: 'invalid_response', status: 0 } as IChannelStoreCredentialError);
        return;
      }
      // Roku uses channel_data; retain compatibility with existing web/native hosts.
      const credentialData = data.channel_data ?? data.channel_Data;
      if (credentialData === undefined || credentialData === null || credentialData === '') {
        resolve(undefined);
        return;
      }
      try {
        if (typeof credentialData !== 'string') {
          reject({ reason: 'invalid_credentials', status: 0 } as IChannelStoreCredentialError);
          return;
        }
        const credentials = JSON.parse(credentialData);
        // ParseJson on Roku returns invalid instead of throwing on malformed JSON.
        if (!credentials || typeof credentials !== 'object' || Array.isArray(credentials)) {
          reject({ reason: 'invalid_credentials', status: 0 } as IChannelStoreCredentialError);
          return;
        }
        resolve(credentials);
      } catch {
        // Never forward parse exceptions or payloads containing credentials.
        reject({ reason: 'invalid_credentials', status: 0 } as IChannelStoreCredentialError);
      }
    });
    channelStore.command = SGNChannelStoreCommands.GetChannelCred;
  });
}
