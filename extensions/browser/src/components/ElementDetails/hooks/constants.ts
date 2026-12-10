import { WebSocketMessageEnum } from "../../../types";
import { NavTab } from "../../../types/store";

export const messageMapGetData = {
    [NavTab.Hosanna]: WebSocketMessageEnum.GetHsViewByHid,
    [NavTab.SGNode]: WebSocketMessageEnum.GetSGViewById,
    [NavTab.CollectionView]: WebSocketMessageEnum.GetCollectionViewDetails,
    [NavTab.IoC]: WebSocketMessageEnum.GetIoCDetails,
  };
  
  export const messageMapSetData = {
    [NavTab.Hosanna]: WebSocketMessageEnum.SetHSFields,
    [NavTab.SGNode]: WebSocketMessageEnum.SetSGFields,
    [NavTab.CollectionView]: WebSocketMessageEnum.SetCollectionViewFields,
    [NavTab.IoC]: WebSocketMessageEnum.SetIoCFields,
  };