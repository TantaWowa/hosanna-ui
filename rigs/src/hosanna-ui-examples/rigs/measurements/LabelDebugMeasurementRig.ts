// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LabelDebugMeasurementRigViewStruct, LabelDebugMeasurementRig } from '@hs-generated/hosanna-ui-examples/rigs/measurements/LabelDebugMeasurementRig-generated-struct';

export { LabelDebugMeasurementRigViewStruct, LabelDebugMeasurementRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LabelDebugMeasurementRigState extends ViewState {
}

@view('LabelDebugMeasurementRig')
export class LabelDebugMeasurementRigView extends BaseExampleScreenView<LabelDebugMeasurementRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        id: 'description',
        wrap: true,
        width: 699,
        numLines: 5,
        text: 'Este dinámico programa presenta semanalmente a José ‘Pepe’ Alonso y a personalidades de la Iglesia y de la comunidad católica hispanoamericana. En el programa se analizan diversos temas relacionados con la fe, la familia y la Iglesia, incluyendo las noticias católicas de mayor relevancia. También cuenta con la participación de los televidentes a través de llamadas telefónicas en directo y por correo electrónico.',
        fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,28',
      }),
    ]
  }
}