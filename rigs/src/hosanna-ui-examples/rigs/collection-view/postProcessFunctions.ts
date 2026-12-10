import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';

export function samplePostProcessFunction(response: IHsFetchResponse) {
  const context = response?.contextData;
  console.info('samplePostProcessFunction called:', response, 'with context:', context);
  // here we can make some manipulation with the response, e.g. add some new fields, remove some fields, etc.
  // for example, we can modify the response data to add a new field
  // response.json = {
  //   ...response.json,
  //   watchlist: 'some new fiel value',
  // };
}