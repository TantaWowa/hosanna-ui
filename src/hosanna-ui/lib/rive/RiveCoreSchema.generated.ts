/* eslint-disable */
/**
 * Generated from the official Rive runtime core definitions.
 *
 * Source: https://github.com/rive-app/rive-runtime
 * Revision: 0eccefad33f92575d732b9511d139a88d2d7ea9a
 * License: MIT, Copyright (c) 2020 Rive
 *
 * Regenerate with:
 *   node scripts/generate-rive-core-schema.mjs /path/to/rive-runtime
 */

export type RiveCoreFieldKind = 'uint' | 'string' | 'float' | 'color' | 'bytes';

export interface RiveCorePropertyDefinition {
  name: string;
  kind: RiveCoreFieldKind;
}

export interface RiveCoreObjectDefinition {
  name: string;
  bases: string[];
}

export const RIVE_CORE_OBJECTS: Record<number, RiveCoreObjectDefinition> = {
  "1": {
    "name": "Artboard",
    "bases": [
      "LayoutComponent",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "2": {
    "name": "Node",
    "bases": [
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "3": {
    "name": "Shape",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "4": {
    "name": "Ellipse",
    "bases": [
      "ParametricPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "5": {
    "name": "StraightVertex",
    "bases": [
      "PathVertex",
      "Vertex",
      "ContainerComponent",
      "Component"
    ]
  },
  "6": {
    "name": "CubicDetachedVertex",
    "bases": [
      "CubicVertex",
      "PathVertex",
      "Vertex",
      "ContainerComponent",
      "Component"
    ]
  },
  "7": {
    "name": "Rectangle",
    "bases": [
      "ParametricPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "8": {
    "name": "Triangle",
    "bases": [
      "ParametricPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "16": {
    "name": "PointsPath",
    "bases": [
      "PointsCommonPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "17": {
    "name": "RadialGradient",
    "bases": [
      "LinearGradient",
      "ContainerComponent",
      "Component"
    ]
  },
  "18": {
    "name": "SolidColor",
    "bases": [
      "Component"
    ]
  },
  "19": {
    "name": "GradientStop",
    "bases": [
      "Component"
    ]
  },
  "20": {
    "name": "Fill",
    "bases": [
      "ShapePaint",
      "ContainerComponent",
      "Component"
    ]
  },
  "22": {
    "name": "LinearGradient",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "23": {
    "name": "Backboard",
    "bases": []
  },
  "24": {
    "name": "Stroke",
    "bases": [
      "ShapePaint",
      "ContainerComponent",
      "Component"
    ]
  },
  "25": {
    "name": "KeyedObject",
    "bases": []
  },
  "26": {
    "name": "KeyedProperty",
    "bases": []
  },
  "27": {
    "name": "Animation",
    "bases": []
  },
  "28": {
    "name": "CubicEaseInterpolator",
    "bases": [
      "CubicInterpolator",
      "KeyFrameInterpolator"
    ]
  },
  "30": {
    "name": "KeyFrameDouble",
    "bases": [
      "InterpolatingKeyFrame",
      "KeyFrame"
    ]
  },
  "31": {
    "name": "LinearAnimation",
    "bases": [
      "LinearAnimationResolver",
      "Animation"
    ]
  },
  "34": {
    "name": "CubicAsymmetricVertex",
    "bases": [
      "CubicVertex",
      "PathVertex",
      "Vertex",
      "ContainerComponent",
      "Component"
    ]
  },
  "35": {
    "name": "CubicMirroredVertex",
    "bases": [
      "CubicVertex",
      "PathVertex",
      "Vertex",
      "ContainerComponent",
      "Component"
    ]
  },
  "37": {
    "name": "KeyFrameColor",
    "bases": [
      "InterpolatingKeyFrame",
      "KeyFrame"
    ]
  },
  "40": {
    "name": "Bone",
    "bases": [
      "SkeletalComponent",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "41": {
    "name": "RootBone",
    "bases": [
      "Bone",
      "SkeletalComponent",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "42": {
    "name": "ClippingShape",
    "bases": [
      "Component"
    ]
  },
  "43": {
    "name": "Skin",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "44": {
    "name": "Tendon",
    "bases": [
      "Component"
    ]
  },
  "45": {
    "name": "Weight",
    "bases": [
      "Component"
    ]
  },
  "46": {
    "name": "CubicWeight",
    "bases": [
      "Weight",
      "Component"
    ]
  },
  "47": {
    "name": "TrimPath",
    "bases": [
      "Component"
    ]
  },
  "48": {
    "name": "DrawTarget",
    "bases": [
      "Component"
    ]
  },
  "49": {
    "name": "DrawRules",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "50": {
    "name": "KeyFrameId",
    "bases": [
      "InterpolatingKeyFrame",
      "KeyFrame"
    ]
  },
  "51": {
    "name": "Polygon",
    "bases": [
      "ParametricPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "52": {
    "name": "Star",
    "bases": [
      "Polygon",
      "ParametricPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "53": {
    "name": "StateMachine",
    "bases": [
      "StateMachineResolver",
      "Animation"
    ]
  },
  "56": {
    "name": "StateMachineNumber",
    "bases": [
      "StateMachineInput",
      "StateMachineComponent"
    ]
  },
  "57": {
    "name": "StateMachineLayer",
    "bases": [
      "StateMachineComponent"
    ]
  },
  "58": {
    "name": "StateMachineTrigger",
    "bases": [
      "StateMachineInput",
      "StateMachineComponent"
    ]
  },
  "59": {
    "name": "StateMachineBool",
    "bases": [
      "StateMachineInput",
      "StateMachineComponent"
    ]
  },
  "61": {
    "name": "AnimationState",
    "bases": [
      "AdvanceableState",
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "62": {
    "name": "AnyState",
    "bases": [
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "63": {
    "name": "EntryState",
    "bases": [
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "64": {
    "name": "ExitState",
    "bases": [
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "65": {
    "name": "StateTransition",
    "bases": [
      "StateMachineLayerComponent"
    ]
  },
  "68": {
    "name": "TransitionTriggerCondition",
    "bases": [
      "TransitionInputCondition",
      "TransitionCondition"
    ]
  },
  "70": {
    "name": "TransitionNumberCondition",
    "bases": [
      "TransitionValueCondition",
      "TransitionInputCondition",
      "TransitionCondition"
    ]
  },
  "71": {
    "name": "TransitionBoolCondition",
    "bases": [
      "TransitionValueCondition",
      "TransitionInputCondition",
      "TransitionCondition"
    ]
  },
  "73": {
    "name": "BlendStateDirect",
    "bases": [
      "BlendState",
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "75": {
    "name": "BlendAnimation1D",
    "bases": [
      "BlendAnimation"
    ]
  },
  "76": {
    "name": "BlendState1DInput",
    "bases": [
      "BlendState1D",
      "BlendState",
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "77": {
    "name": "BlendAnimationDirect",
    "bases": [
      "BlendAnimation"
    ]
  },
  "78": {
    "name": "BlendStateTransition",
    "bases": [
      "StateTransition",
      "StateMachineLayerComponent"
    ]
  },
  "81": {
    "name": "IKConstraint",
    "bases": [
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "82": {
    "name": "DistanceConstraint",
    "bases": [
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "83": {
    "name": "TransformConstraint",
    "bases": [
      "TransformSpaceConstraint",
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "84": {
    "name": "KeyFrameBool",
    "bases": [
      "InterpolatingKeyFrame",
      "KeyFrame"
    ]
  },
  "87": {
    "name": "TranslationConstraint",
    "bases": [
      "TransformComponentConstraintY",
      "TransformComponentConstraint",
      "TransformSpaceConstraint",
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "88": {
    "name": "ScaleConstraint",
    "bases": [
      "TransformComponentConstraintY",
      "TransformComponentConstraint",
      "TransformSpaceConstraint",
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "89": {
    "name": "RotationConstraint",
    "bases": [
      "TransformComponentConstraint",
      "TransformSpaceConstraint",
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "92": {
    "name": "NestedArtboard",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "95": {
    "name": "NestedStateMachine",
    "bases": [
      "NestedAnimation",
      "ContainerComponent",
      "Component"
    ]
  },
  "96": {
    "name": "NestedSimpleAnimation",
    "bases": [
      "NestedLinearAnimation",
      "NestedAnimation",
      "ContainerComponent",
      "Component"
    ]
  },
  "98": {
    "name": "NestedRemapAnimation",
    "bases": [
      "NestedLinearAnimation",
      "NestedAnimation",
      "ContainerComponent",
      "Component"
    ]
  },
  "100": {
    "name": "Image",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "102": {
    "name": "Folder",
    "bases": [
      "Asset"
    ]
  },
  "105": {
    "name": "ImageAsset",
    "bases": [
      "DrawableAsset",
      "FileAsset",
      "Asset"
    ]
  },
  "106": {
    "name": "FileAssetContents",
    "bases": []
  },
  "108": {
    "name": "MeshVertex",
    "bases": [
      "Vertex",
      "ContainerComponent",
      "Component"
    ]
  },
  "109": {
    "name": "Mesh",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "111": {
    "name": "ContourMeshVertex",
    "bases": [
      "MeshVertex",
      "Vertex",
      "ContainerComponent",
      "Component"
    ]
  },
  "114": {
    "name": "StateMachineListenerSingle",
    "bases": [
      "StateMachineListener",
      "StateMachineComponent"
    ]
  },
  "115": {
    "name": "ListenerTriggerChange",
    "bases": [
      "ListenerInputChange",
      "ListenerAction"
    ]
  },
  "117": {
    "name": "ListenerBoolChange",
    "bases": [
      "ListenerInputChange",
      "ListenerAction"
    ]
  },
  "118": {
    "name": "ListenerNumberChange",
    "bases": [
      "ListenerInputChange",
      "ListenerAction"
    ]
  },
  "122": {
    "name": "NestedTrigger",
    "bases": [
      "NestedInput",
      "Component"
    ]
  },
  "123": {
    "name": "NestedBool",
    "bases": [
      "NestedInput",
      "Component"
    ]
  },
  "124": {
    "name": "NestedNumber",
    "bases": [
      "NestedInput",
      "Component"
    ]
  },
  "126": {
    "name": "ListenerAlignTarget",
    "bases": [
      "ListenerAction"
    ]
  },
  "127": {
    "name": "CustomPropertyNumber",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "128": {
    "name": "Event",
    "bases": [
      "CustomPropertyGroup",
      "ContainerComponent",
      "Component"
    ]
  },
  "129": {
    "name": "CustomPropertyBoolean",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "130": {
    "name": "CustomPropertyString",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "131": {
    "name": "OpenUrlEvent",
    "bases": [
      "Event",
      "CustomPropertyGroup",
      "ContainerComponent",
      "Component"
    ]
  },
  "134": {
    "name": "Text",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "135": {
    "name": "TextValueRun",
    "bases": [
      "Component"
    ]
  },
  "137": {
    "name": "TextStylePaint",
    "bases": [
      "TextStyle",
      "ContainerComponent",
      "Component"
    ]
  },
  "138": {
    "name": "CubicValueInterpolator",
    "bases": [
      "CubicInterpolator",
      "KeyFrameInterpolator"
    ]
  },
  "141": {
    "name": "FontAsset",
    "bases": [
      "FileAsset",
      "Asset"
    ]
  },
  "142": {
    "name": "KeyFrameString",
    "bases": [
      "InterpolatingKeyFrame",
      "KeyFrame"
    ]
  },
  "144": {
    "name": "TextStyleAxis",
    "bases": [
      "Component"
    ]
  },
  "147": {
    "name": "Solo",
    "bases": [
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "148": {
    "name": "Joystick",
    "bases": [
      "Component"
    ]
  },
  "158": {
    "name": "TextModifierRange",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "159": {
    "name": "TextModifierGroup",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "162": {
    "name": "TextVariationModifier",
    "bases": [
      "TextShapeModifier",
      "TextModifier",
      "Component"
    ]
  },
  "163": {
    "name": "CubicInterpolatorComponent",
    "bases": [
      "Component"
    ]
  },
  "164": {
    "name": "TextStyleFeature",
    "bases": [
      "Component"
    ]
  },
  "165": {
    "name": "FollowPathConstraint",
    "bases": [
      "TransformSpaceConstraint",
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "168": {
    "name": "ListenerFireEvent",
    "bases": [
      "ListenerAction"
    ]
  },
  "169": {
    "name": "StateMachineFireEvent",
    "bases": [
      "StateMachineFireAction"
    ]
  },
  "171": {
    "name": "KeyFrameCallback",
    "bases": [
      "KeyFrame"
    ]
  },
  "174": {
    "name": "ElasticInterpolator",
    "bases": [
      "KeyFrameInterpolator"
    ]
  },
  "406": {
    "name": "AudioAsset",
    "bases": [
      "ExportAudio",
      "FileAsset",
      "Asset"
    ]
  },
  "407": {
    "name": "AudioEvent",
    "bases": [
      "Event",
      "CustomPropertyGroup",
      "ContainerComponent",
      "Component"
    ]
  },
  "409": {
    "name": "LayoutComponent",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "420": {
    "name": "LayoutComponentStyle",
    "bases": [
      "Component"
    ]
  },
  "426": {
    "name": "ViewModelInstanceColor",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "427": {
    "name": "ViewModelInstanceListItem",
    "bases": []
  },
  "428": {
    "name": "ViewModelInstanceValue",
    "bases": [
      "Component"
    ]
  },
  "429": {
    "name": "ViewModelComponent",
    "bases": []
  },
  "430": {
    "name": "ViewModelProperty",
    "bases": [
      "ViewModelComponent"
    ]
  },
  "431": {
    "name": "ViewModelPropertyNumber",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "432": {
    "name": "ViewModelInstanceEnum",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "433": {
    "name": "ViewModelInstanceString",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "434": {
    "name": "ViewModelPropertyList",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "435": {
    "name": "ViewModel",
    "bases": [
      "ViewModelComponent"
    ]
  },
  "436": {
    "name": "ViewModelPropertyViewModel",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "437": {
    "name": "ViewModelInstance",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "438": {
    "name": "DataEnumCustom",
    "bases": [
      "DataEnum"
    ]
  },
  "439": {
    "name": "ViewModelPropertyEnumCustom",
    "bases": [
      "ViewModelPropertyEnum",
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "440": {
    "name": "ViewModelPropertyColor",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "441": {
    "name": "ViewModelInstanceList",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "442": {
    "name": "ViewModelInstanceNumber",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "443": {
    "name": "ViewModelPropertyString",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "444": {
    "name": "ViewModelInstanceViewModel",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "445": {
    "name": "DataEnumValue",
    "bases": []
  },
  "446": {
    "name": "DataBind",
    "bases": []
  },
  "447": {
    "name": "DataBindContext",
    "bases": [
      "DataBind"
    ]
  },
  "448": {
    "name": "ViewModelPropertyBoolean",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "449": {
    "name": "ViewModelInstanceBoolean",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "450": {
    "name": "KeyFrameUint",
    "bases": [
      "InterpolatingKeyFrame",
      "KeyFrame"
    ]
  },
  "451": {
    "name": "NestedArtboardLeaf",
    "bases": [
      "NestedArtboard",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "452": {
    "name": "NestedArtboardLayout",
    "bases": [
      "NestedArtboard",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "471": {
    "name": "BindablePropertyString",
    "bases": [
      "BindableProperty"
    ]
  },
  "472": {
    "name": "BindablePropertyBoolean",
    "bases": [
      "BindableProperty"
    ]
  },
  "473": {
    "name": "BindablePropertyNumber",
    "bases": [
      "BindableProperty"
    ]
  },
  "474": {
    "name": "BindablePropertyEnum",
    "bases": [
      "BindableProperty"
    ]
  },
  "475": {
    "name": "BindablePropertyColor",
    "bases": [
      "BindableProperty"
    ]
  },
  "479": {
    "name": "TransitionPropertyViewModelComparator",
    "bases": [
      "TransitionPropertyComparator",
      "TransitionComparator"
    ]
  },
  "481": {
    "name": "TransitionValueBooleanComparator",
    "bases": [
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "482": {
    "name": "TransitionViewModelCondition",
    "bases": [
      "TransitionCondition"
    ]
  },
  "483": {
    "name": "TransitionValueColorComparator",
    "bases": [
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "484": {
    "name": "TransitionValueNumberComparator",
    "bases": [
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "485": {
    "name": "TransitionValueEnumComparator",
    "bases": [
      "TransitionValueIdComparator",
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "486": {
    "name": "TransitionValueStringComparator",
    "bases": [
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "487": {
    "name": "ListenerViewModelChange",
    "bases": [
      "ListenerAction"
    ]
  },
  "489": {
    "name": "DataConverterRounder",
    "bases": [
      "DataConverter"
    ]
  },
  "490": {
    "name": "DataConverterToString",
    "bases": [
      "DataConverter"
    ]
  },
  "491": {
    "name": "NSlicerTileMode",
    "bases": [
      "Component"
    ]
  },
  "493": {
    "name": "NSlicer",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "494": {
    "name": "AxisY",
    "bases": [
      "Axis",
      "Component"
    ]
  },
  "495": {
    "name": "AxisX",
    "bases": [
      "Axis",
      "Component"
    ]
  },
  "496": {
    "name": "TransitionPropertyArtboardComparator",
    "bases": [
      "TransitionPropertyComparator",
      "TransitionComparator"
    ]
  },
  "497": {
    "name": "TransitionArtboardCondition",
    "bases": [
      "TransitionViewModelCondition",
      "TransitionCondition"
    ]
  },
  "498": {
    "name": "DataConverterGroupItem",
    "bases": []
  },
  "499": {
    "name": "DataConverterGroup",
    "bases": [
      "DataConverter"
    ]
  },
  "500": {
    "name": "DataConverterOperationValue",
    "bases": [
      "DataConverterOperation",
      "DataConverter"
    ]
  },
  "501": {
    "name": "ViewModelInstanceTrigger",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "502": {
    "name": "ViewModelPropertyTrigger",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "503": {
    "name": "BindablePropertyTrigger",
    "bases": [
      "BindablePropertyInteger",
      "BindableProperty"
    ]
  },
  "504": {
    "name": "DataConverterTrigger",
    "bases": [
      "DataConverter"
    ]
  },
  "505": {
    "name": "TransitionValueTriggerComparator",
    "bases": [
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "506": {
    "name": "DashPath",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "507": {
    "name": "Dash",
    "bases": [
      "Component"
    ]
  },
  "508": {
    "name": "NSlicedNode",
    "bases": [
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "509": {
    "name": "ViewModelPropertyEnum",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "510": {
    "name": "DataEnum",
    "bases": []
  },
  "511": {
    "name": "ViewModelPropertyEnumSystem",
    "bases": [
      "ViewModelPropertyEnum",
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "512": {
    "name": "DataEnumSystem",
    "bases": [
      "DataEnum"
    ]
  },
  "513": {
    "name": "ForegroundLayoutDrawable",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "514": {
    "name": "DataConverterSystemDegsToRads",
    "bases": [
      "DataConverterOperationValue",
      "DataConverterOperation",
      "DataConverter"
    ]
  },
  "515": {
    "name": "DataConverterSystemNormalizer",
    "bases": [
      "DataConverterOperationValue",
      "DataConverterOperation",
      "DataConverter"
    ]
  },
  "516": {
    "name": "DataConverterOperation",
    "bases": [
      "DataConverter"
    ]
  },
  "517": {
    "name": "DataConverterOperationViewModel",
    "bases": [
      "DataConverterOperation",
      "DataConverter"
    ]
  },
  "519": {
    "name": "DataConverterRangeMapper",
    "bases": [
      "DataConverter"
    ]
  },
  "521": {
    "name": "ScrollConstraint",
    "bases": [
      "DraggableConstraint",
      "Constraint",
      "Component"
    ]
  },
  "522": {
    "name": "ScrollBarConstraint",
    "bases": [
      "DraggableConstraint",
      "Constraint",
      "Component"
    ]
  },
  "524": {
    "name": "ClampedScrollPhysics",
    "bases": [
      "ScrollPhysics",
      "Component"
    ]
  },
  "525": {
    "name": "ElasticScrollPhysics",
    "bases": [
      "ScrollPhysics",
      "Component"
    ]
  },
  "528": {
    "name": "BlendState1DViewModel",
    "bases": [
      "BlendState1D",
      "BlendState",
      "LayerState",
      "StateMachineLayerComponent"
    ]
  },
  "529": {
    "name": "ScriptAsset",
    "bases": [
      "TextAsset",
      "FileAsset",
      "Asset"
    ]
  },
  "530": {
    "name": "DataConverterStringPad",
    "bases": [
      "DataConverter"
    ]
  },
  "531": {
    "name": "DataConverterStringRemoveZeros",
    "bases": [
      "DataConverter"
    ]
  },
  "532": {
    "name": "DataConverterStringTrim",
    "bases": [
      "DataConverter"
    ]
  },
  "533": {
    "name": "Feather",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "534": {
    "name": "DataConverterInterpolator",
    "bases": [
      "DataConverter"
    ]
  },
  "535": {
    "name": "DataConverterBooleanNegate",
    "bases": [
      "DataConverter"
    ]
  },
  "536": {
    "name": "DataConverterFormula",
    "bases": [
      "DataConverter"
    ]
  },
  "537": {
    "name": "FormulaToken",
    "bases": []
  },
  "538": {
    "name": "FormulaTokenArgumentSeparator",
    "bases": [
      "FormulaToken"
    ]
  },
  "539": {
    "name": "FormulaTokenParenthesis",
    "bases": [
      "FormulaToken"
    ]
  },
  "540": {
    "name": "FormulaTokenParenthesisClose",
    "bases": [
      "FormulaTokenParenthesis",
      "FormulaToken"
    ]
  },
  "541": {
    "name": "FormulaTokenOperation",
    "bases": [
      "FormulaToken"
    ]
  },
  "542": {
    "name": "FormulaTokenFunction",
    "bases": [
      "FormulaTokenParenthesis",
      "FormulaToken"
    ]
  },
  "543": {
    "name": "FormulaTokenValue",
    "bases": [
      "FormulaToken"
    ]
  },
  "544": {
    "name": "FormulaTokenParenthesisOpen",
    "bases": [
      "FormulaTokenParenthesis",
      "FormulaToken"
    ]
  },
  "545": {
    "name": "FormulaTokenInput",
    "bases": [
      "FormulaToken"
    ]
  },
  "547": {
    "name": "TextFollowPathModifier",
    "bases": [
      "TextTargetModifier",
      "TextModifier",
      "Component"
    ]
  },
  "548": {
    "name": "CustomPropertyGroup",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "558": {
    "name": "LibraryAsset",
    "bases": [
      "FileAsset",
      "Asset"
    ]
  },
  "559": {
    "name": "ArtboardComponentList",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "564": {
    "name": "ViewModelPropertySymbolListIndex",
    "bases": [
      "ViewModelPropertySymbol",
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "566": {
    "name": "ViewModelInstanceSymbolListIndex",
    "bases": [
      "ViewModelInstanceSymbol",
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "567": {
    "name": "BindablePropertyInteger",
    "bases": [
      "BindableProperty"
    ]
  },
  "568": {
    "name": "DataConverterNumberToList",
    "bases": [
      "DataConverter"
    ]
  },
  "569": {
    "name": "TextInput",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "571": {
    "name": "TextInputCursor",
    "bases": [
      "TextInputDrawable",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "572": {
    "name": "TextInputText",
    "bases": [
      "TextInputDrawable",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "573": {
    "name": "TextStyle",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "574": {
    "name": "TextInputSelection",
    "bases": [
      "TextInputDrawable",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "575": {
    "name": "TextInputSelectedText",
    "bases": [
      "TextInputDrawable",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "584": {
    "name": "ViewModelPropertyAsset",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "585": {
    "name": "ViewModelPropertyAssetImage",
    "bases": [
      "ViewModelPropertyAsset",
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "586": {
    "name": "ViewModelInstanceAsset",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "587": {
    "name": "ViewModelInstanceAssetImage",
    "bases": [
      "ViewModelInstanceAsset",
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "588": {
    "name": "BindablePropertyAsset",
    "bases": [
      "BindablePropertyId",
      "BindableProperty"
    ]
  },
  "590": {
    "name": "BindablePropertyList",
    "bases": [
      "BindableProperty"
    ]
  },
  "591": {
    "name": "DataConverterListToLength",
    "bases": [
      "DataConverter"
    ]
  },
  "592": {
    "name": "CustomPropertyColor",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "593": {
    "name": "TransitionSelfComparator",
    "bases": [
      "TransitionComparator"
    ]
  },
  "597": {
    "name": "BindablePropertyArtboard",
    "bases": [
      "BindablePropertyId",
      "BindableProperty"
    ]
  },
  "598": {
    "name": "ViewModelPropertyArtboard",
    "bases": [
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "599": {
    "name": "ViewModelInstanceArtboard",
    "bases": [
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "601": {
    "name": "TransitionValueIdComparator",
    "bases": [
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "602": {
    "name": "TransitionValueAssetComparator",
    "bases": [
      "TransitionValueIdComparator",
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "603": {
    "name": "ScriptedDrawable",
    "bases": [
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "606": {
    "name": "ArtboardComponentListOverride",
    "bases": [
      "Component"
    ]
  },
  "611": {
    "name": "ScriptInputNumber",
    "bases": [
      "CustomPropertyNumber",
      "CustomProperty",
      "Component"
    ]
  },
  "612": {
    "name": "ScriptInputViewModelProperty",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "613": {
    "name": "CustomPropertyTrigger",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "614": {
    "name": "StateMachineFireTrigger",
    "bases": [
      "StateMachineFireAction"
    ]
  },
  "616": {
    "name": "CustomPropertyEnum",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "617": {
    "name": "DataConverterToNumber",
    "bases": [
      "DataConverter"
    ]
  },
  "618": {
    "name": "ScriptInputTrigger",
    "bases": [
      "CustomPropertyTrigger",
      "CustomProperty",
      "Component"
    ]
  },
  "619": {
    "name": "ListPath",
    "bases": [
      "PointsCommonPath",
      "Path",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "621": {
    "name": "ScriptInputArtboard",
    "bases": [
      "CustomProperty",
      "Component"
    ]
  },
  "625": {
    "name": "ListFollowPathConstraint",
    "bases": [
      "FollowPathConstraint",
      "TransformSpaceConstraint",
      "TargetedConstraint",
      "Constraint",
      "Component"
    ]
  },
  "626": {
    "name": "ScriptInputColor",
    "bases": [
      "CustomPropertyColor",
      "CustomProperty",
      "Component"
    ]
  },
  "627": {
    "name": "ScriptInputString",
    "bases": [
      "CustomPropertyString",
      "CustomProperty",
      "Component"
    ]
  },
  "629": {
    "name": "ScriptedDataConverter",
    "bases": [
      "DataConverter"
    ]
  },
  "630": {
    "name": "TransitionValueArtboardComparator",
    "bases": [
      "TransitionValueIdComparator",
      "TransitionValueComparator",
      "TransitionComparator"
    ]
  },
  "631": {
    "name": "ScriptInputBoolean",
    "bases": [
      "CustomPropertyBoolean",
      "CustomProperty",
      "Component"
    ]
  },
  "637": {
    "name": "ScriptedLayout",
    "bases": [
      "ScriptedDrawable",
      "Drawable",
      "Node",
      "TransformComponent",
      "WorldTransformComponent",
      "ContainerComponent",
      "Component"
    ]
  },
  "640": {
    "name": "ScriptedPathEffect",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "642": {
    "name": "ManifestAsset",
    "bases": [
      "FileAsset",
      "Asset"
    ]
  },
  "643": {
    "name": "DataBindPath",
    "bases": []
  },
  "644": {
    "name": "TargetEffect",
    "bases": [
      "Component"
    ]
  },
  "645": {
    "name": "GroupEffect",
    "bases": [
      "ContainerComponent",
      "Component"
    ]
  },
  "646": {
    "name": "ScriptedListenerAction",
    "bases": [
      "ListenerAction"
    ]
  },
  "647": {
    "name": "ScriptedTransitionCondition",
    "bases": [
      "TransitionCondition"
    ]
  },
  "648": {
    "name": "ArtboardListMapRule",
    "bases": [
      "Component"
    ]
  },
  "649": {
    "name": "BlobAsset",
    "bases": [
      "FileAsset",
      "Asset"
    ]
  },
  "652": {
    "name": "FocusActionTarget",
    "bases": [
      "FocusAction",
      "ListenerAction"
    ]
  },
  "653": {
    "name": "FocusData",
    "bases": [
      "Component"
    ]
  },
  "654": {
    "name": "StateMachineListener",
    "bases": [
      "StateMachineComponent"
    ]
  },
  "658": {
    "name": "ListenerInputType",
    "bases": []
  },
  "659": {
    "name": "ListenerInputTypeEvent",
    "bases": [
      "ListenerInputType"
    ]
  },
  "660": {
    "name": "ListenerInputTypeViewModel",
    "bases": [
      "ListenerInputType"
    ]
  },
  "662": {
    "name": "BindablePropertyViewModel",
    "bases": [
      "BindablePropertyId",
      "BindableProperty"
    ]
  },
  "663": {
    "name": "UserInput",
    "bases": []
  },
  "664": {
    "name": "KeyboardInput",
    "bases": [
      "UserInput"
    ]
  },
  "665": {
    "name": "ListenerInputTypeKeyboard",
    "bases": [
      "ListenerInputType"
    ]
  },
  "666": {
    "name": "ListenerInputTypeText",
    "bases": [
      "ListenerInputType"
    ]
  },
  "667": {
    "name": "TransitionPropertyComponentComparator",
    "bases": [
      "TransitionPropertyComparator",
      "TransitionComparator"
    ]
  },
  "668": {
    "name": "SemanticData",
    "bases": [
      "Component"
    ]
  },
  "669": {
    "name": "ListenerInputTypeSemantic",
    "bases": [
      "ListenerInputType"
    ]
  },
  "670": {
    "name": "SemanticInput",
    "bases": [
      "UserInput"
    ]
  },
  "672": {
    "name": "FocusActionTraversal",
    "bases": [
      "FocusAction",
      "ListenerAction"
    ]
  },
  "970": {
    "name": "ShaderAsset",
    "bases": [
      "TextAsset",
      "FileAsset",
      "Asset"
    ]
  },
  "972": {
    "name": "ScriptedInterpolator",
    "bases": [
      "KeyFrameInterpolator"
    ]
  },
  "973": {
    "name": "ListenerInputTypeGamepad",
    "bases": [
      "ListenerInputType"
    ]
  },
  "974": {
    "name": "GamepadInput",
    "bases": [
      "UserInput"
    ]
  },
  "1034": {
    "name": "ViewModelPropertyAssetFont",
    "bases": [
      "ViewModelPropertyAsset",
      "ViewModelProperty",
      "ViewModelComponent"
    ]
  },
  "1035": {
    "name": "ViewModelInstanceAssetFont",
    "bases": [
      "ViewModelInstanceAsset",
      "ViewModelInstanceValue",
      "Component"
    ]
  },
  "1037": {
    "name": "FocusActionClear",
    "bases": [
      "FocusAction",
      "ListenerAction"
    ]
  },
  "1038": {
    "name": "TransitionFocusCondition",
    "bases": [
      "TransitionViewModelCondition",
      "TransitionCondition"
    ]
  },
  "1039": {
    "name": "NestedArtboardOrigin",
    "bases": [
      "Component"
    ]
  }
};

export const RIVE_CORE_PROPERTIES: Record<number, RiveCorePropertyDefinition> = {
  "4": {
    "name": "name",
    "kind": "string"
  },
  "5": {
    "name": "parentId",
    "kind": "uint"
  },
  "7": {
    "name": "width",
    "kind": "float"
  },
  "8": {
    "name": "height",
    "kind": "float"
  },
  "9": {
    "name": "x",
    "kind": "float"
  },
  "10": {
    "name": "y",
    "kind": "float"
  },
  "11": {
    "name": "originX",
    "kind": "float"
  },
  "12": {
    "name": "originY",
    "kind": "float"
  },
  "13": {
    "name": "x",
    "kind": "float"
  },
  "14": {
    "name": "y",
    "kind": "float"
  },
  "15": {
    "name": "rotation",
    "kind": "float"
  },
  "16": {
    "name": "scaleX",
    "kind": "float"
  },
  "17": {
    "name": "scaleY",
    "kind": "float"
  },
  "18": {
    "name": "opacity",
    "kind": "float"
  },
  "20": {
    "name": "width",
    "kind": "float"
  },
  "21": {
    "name": "height",
    "kind": "float"
  },
  "23": {
    "name": "blendModeValue",
    "kind": "uint"
  },
  "24": {
    "name": "x",
    "kind": "float"
  },
  "25": {
    "name": "y",
    "kind": "float"
  },
  "26": {
    "name": "radius",
    "kind": "float"
  },
  "31": {
    "name": "cornerRadiusTL",
    "kind": "float"
  },
  "32": {
    "name": "isClosed",
    "kind": "uint"
  },
  "33": {
    "name": "startY",
    "kind": "float"
  },
  "34": {
    "name": "endX",
    "kind": "float"
  },
  "35": {
    "name": "endY",
    "kind": "float"
  },
  "37": {
    "name": "colorValue",
    "kind": "color"
  },
  "38": {
    "name": "colorValue",
    "kind": "color"
  },
  "39": {
    "name": "position",
    "kind": "float"
  },
  "40": {
    "name": "fillRule",
    "kind": "uint"
  },
  "41": {
    "name": "isVisible",
    "kind": "uint"
  },
  "42": {
    "name": "startX",
    "kind": "float"
  },
  "46": {
    "name": "opacity",
    "kind": "float"
  },
  "47": {
    "name": "thickness",
    "kind": "float"
  },
  "48": {
    "name": "cap",
    "kind": "uint"
  },
  "49": {
    "name": "join",
    "kind": "uint"
  },
  "50": {
    "name": "transformAffectsStroke",
    "kind": "uint"
  },
  "51": {
    "name": "objectId",
    "kind": "uint"
  },
  "53": {
    "name": "propertyKey",
    "kind": "uint"
  },
  "55": {
    "name": "name",
    "kind": "string"
  },
  "56": {
    "name": "fps",
    "kind": "uint"
  },
  "57": {
    "name": "duration",
    "kind": "uint"
  },
  "58": {
    "name": "speed",
    "kind": "float"
  },
  "59": {
    "name": "loopValue",
    "kind": "uint"
  },
  "60": {
    "name": "workStart",
    "kind": "uint"
  },
  "61": {
    "name": "workEnd",
    "kind": "uint"
  },
  "62": {
    "name": "enableWorkArea",
    "kind": "uint"
  },
  "63": {
    "name": "x1",
    "kind": "float"
  },
  "64": {
    "name": "y1",
    "kind": "float"
  },
  "65": {
    "name": "x2",
    "kind": "float"
  },
  "66": {
    "name": "y2",
    "kind": "float"
  },
  "67": {
    "name": "frame",
    "kind": "uint"
  },
  "68": {
    "name": "interpolationType",
    "kind": "uint"
  },
  "69": {
    "name": "interpolatorId",
    "kind": "uint"
  },
  "70": {
    "name": "value",
    "kind": "float"
  },
  "79": {
    "name": "rotation",
    "kind": "float"
  },
  "80": {
    "name": "inDistance",
    "kind": "float"
  },
  "81": {
    "name": "outDistance",
    "kind": "float"
  },
  "82": {
    "name": "rotation",
    "kind": "float"
  },
  "83": {
    "name": "distance",
    "kind": "float"
  },
  "84": {
    "name": "inRotation",
    "kind": "float"
  },
  "85": {
    "name": "inDistance",
    "kind": "float"
  },
  "86": {
    "name": "outRotation",
    "kind": "float"
  },
  "87": {
    "name": "outDistance",
    "kind": "float"
  },
  "88": {
    "name": "value",
    "kind": "color"
  },
  "89": {
    "name": "length",
    "kind": "float"
  },
  "90": {
    "name": "x",
    "kind": "float"
  },
  "91": {
    "name": "y",
    "kind": "float"
  },
  "92": {
    "name": "sourceId",
    "kind": "uint"
  },
  "93": {
    "name": "fillRule",
    "kind": "uint"
  },
  "94": {
    "name": "isVisible",
    "kind": "uint"
  },
  "95": {
    "name": "boneId",
    "kind": "uint"
  },
  "96": {
    "name": "xx",
    "kind": "float"
  },
  "97": {
    "name": "yx",
    "kind": "float"
  },
  "98": {
    "name": "xy",
    "kind": "float"
  },
  "99": {
    "name": "yy",
    "kind": "float"
  },
  "100": {
    "name": "tx",
    "kind": "float"
  },
  "101": {
    "name": "ty",
    "kind": "float"
  },
  "102": {
    "name": "values",
    "kind": "uint"
  },
  "103": {
    "name": "indices",
    "kind": "uint"
  },
  "104": {
    "name": "xx",
    "kind": "float"
  },
  "105": {
    "name": "yx",
    "kind": "float"
  },
  "106": {
    "name": "xy",
    "kind": "float"
  },
  "107": {
    "name": "yy",
    "kind": "float"
  },
  "108": {
    "name": "tx",
    "kind": "float"
  },
  "109": {
    "name": "ty",
    "kind": "float"
  },
  "110": {
    "name": "inValues",
    "kind": "uint"
  },
  "111": {
    "name": "inIndices",
    "kind": "uint"
  },
  "112": {
    "name": "outValues",
    "kind": "uint"
  },
  "113": {
    "name": "outIndices",
    "kind": "uint"
  },
  "114": {
    "name": "start",
    "kind": "float"
  },
  "115": {
    "name": "end",
    "kind": "float"
  },
  "116": {
    "name": "offset",
    "kind": "float"
  },
  "117": {
    "name": "modeValue",
    "kind": "uint"
  },
  "119": {
    "name": "drawableId",
    "kind": "uint"
  },
  "120": {
    "name": "placementValue",
    "kind": "uint"
  },
  "121": {
    "name": "drawTargetId",
    "kind": "uint"
  },
  "122": {
    "name": "value",
    "kind": "uint"
  },
  "123": {
    "name": "originX",
    "kind": "float"
  },
  "124": {
    "name": "originY",
    "kind": "float"
  },
  "125": {
    "name": "points",
    "kind": "uint"
  },
  "126": {
    "name": "cornerRadius",
    "kind": "float"
  },
  "127": {
    "name": "innerRadius",
    "kind": "float"
  },
  "128": {
    "name": "pathFlags",
    "kind": "uint"
  },
  "129": {
    "name": "drawableFlags",
    "kind": "uint"
  },
  "138": {
    "name": "name",
    "kind": "string"
  },
  "140": {
    "name": "value",
    "kind": "float"
  },
  "141": {
    "name": "value",
    "kind": "uint"
  },
  "149": {
    "name": "animationId",
    "kind": "uint"
  },
  "151": {
    "name": "stateToId",
    "kind": "uint"
  },
  "152": {
    "name": "flags",
    "kind": "uint"
  },
  "155": {
    "name": "inputId",
    "kind": "uint"
  },
  "156": {
    "name": "opValue",
    "kind": "uint"
  },
  "157": {
    "name": "value",
    "kind": "float"
  },
  "158": {
    "name": "duration",
    "kind": "uint"
  },
  "160": {
    "name": "exitTime",
    "kind": "uint"
  },
  "161": {
    "name": "cornerRadiusTR",
    "kind": "float"
  },
  "162": {
    "name": "cornerRadiusBL",
    "kind": "float"
  },
  "163": {
    "name": "cornerRadiusBR",
    "kind": "float"
  },
  "164": {
    "name": "linkCornerRadius",
    "kind": "uint"
  },
  "165": {
    "name": "animationId",
    "kind": "uint"
  },
  "166": {
    "name": "value",
    "kind": "float"
  },
  "167": {
    "name": "inputId",
    "kind": "uint"
  },
  "168": {
    "name": "inputId",
    "kind": "uint"
  },
  "171": {
    "name": "exitBlendAnimationId",
    "kind": "uint"
  },
  "172": {
    "name": "strength",
    "kind": "float"
  },
  "173": {
    "name": "targetId",
    "kind": "uint"
  },
  "174": {
    "name": "invertDirection",
    "kind": "uint"
  },
  "175": {
    "name": "parentBoneCount",
    "kind": "uint"
  },
  "177": {
    "name": "distance",
    "kind": "float"
  },
  "178": {
    "name": "modeValue",
    "kind": "uint"
  },
  "179": {
    "name": "sourceSpaceValue",
    "kind": "uint"
  },
  "180": {
    "name": "destSpaceValue",
    "kind": "uint"
  },
  "181": {
    "name": "value",
    "kind": "uint"
  },
  "182": {
    "name": "copyFactor",
    "kind": "float"
  },
  "183": {
    "name": "minValue",
    "kind": "float"
  },
  "184": {
    "name": "maxValue",
    "kind": "float"
  },
  "185": {
    "name": "copyFactorY",
    "kind": "float"
  },
  "186": {
    "name": "minValueY",
    "kind": "float"
  },
  "187": {
    "name": "maxValueY",
    "kind": "float"
  },
  "188": {
    "name": "offset",
    "kind": "uint"
  },
  "189": {
    "name": "doesCopy",
    "kind": "uint"
  },
  "190": {
    "name": "min",
    "kind": "uint"
  },
  "191": {
    "name": "max",
    "kind": "uint"
  },
  "192": {
    "name": "doesCopyY",
    "kind": "uint"
  },
  "193": {
    "name": "minY",
    "kind": "uint"
  },
  "194": {
    "name": "maxY",
    "kind": "uint"
  },
  "195": {
    "name": "minMaxSpaceValue",
    "kind": "uint"
  },
  "196": {
    "name": "clip",
    "kind": "uint"
  },
  "197": {
    "name": "artboardId",
    "kind": "uint"
  },
  "198": {
    "name": "animationId",
    "kind": "uint"
  },
  "199": {
    "name": "speed",
    "kind": "float"
  },
  "200": {
    "name": "mix",
    "kind": "float"
  },
  "201": {
    "name": "isPlaying",
    "kind": "uint"
  },
  "202": {
    "name": "time",
    "kind": "float"
  },
  "203": {
    "name": "name",
    "kind": "string"
  },
  "204": {
    "name": "assetId",
    "kind": "uint"
  },
  "206": {
    "name": "assetId",
    "kind": "uint"
  },
  "207": {
    "name": "height",
    "kind": "float"
  },
  "208": {
    "name": "width",
    "kind": "float"
  },
  "212": {
    "name": "bytes",
    "kind": "bytes"
  },
  "215": {
    "name": "u",
    "kind": "float"
  },
  "216": {
    "name": "v",
    "kind": "float"
  },
  "219": {
    "name": "fromId",
    "kind": "uint"
  },
  "220": {
    "name": "toId",
    "kind": "uint"
  },
  "223": {
    "name": "triangleIndexBytes",
    "kind": "bytes"
  },
  "224": {
    "name": "targetId",
    "kind": "uint"
  },
  "225": {
    "name": "listenerTypeValue",
    "kind": "uint"
  },
  "227": {
    "name": "inputId",
    "kind": "uint"
  },
  "228": {
    "name": "value",
    "kind": "uint"
  },
  "229": {
    "name": "value",
    "kind": "float"
  },
  "236": {
    "name": "defaultStateMachineId",
    "kind": "uint"
  },
  "237": {
    "name": "inputId",
    "kind": "uint"
  },
  "238": {
    "name": "nestedValue",
    "kind": "uint"
  },
  "239": {
    "name": "nestedValue",
    "kind": "float"
  },
  "240": {
    "name": "targetId",
    "kind": "uint"
  },
  "243": {
    "name": "propertyValue",
    "kind": "float"
  },
  "245": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "246": {
    "name": "propertyValue",
    "kind": "string"
  },
  "248": {
    "name": "url",
    "kind": "string"
  },
  "249": {
    "name": "targetValue",
    "kind": "uint"
  },
  "268": {
    "name": "text",
    "kind": "string"
  },
  "272": {
    "name": "styleId",
    "kind": "uint"
  },
  "274": {
    "name": "fontSize",
    "kind": "float"
  },
  "279": {
    "name": "fontAssetId",
    "kind": "uint"
  },
  "280": {
    "name": "value",
    "kind": "string"
  },
  "281": {
    "name": "alignValue",
    "kind": "uint"
  },
  "284": {
    "name": "sizingValue",
    "kind": "uint"
  },
  "285": {
    "name": "width",
    "kind": "float"
  },
  "286": {
    "name": "height",
    "kind": "float"
  },
  "287": {
    "name": "overflowValue",
    "kind": "uint"
  },
  "288": {
    "name": "axisValue",
    "kind": "float"
  },
  "289": {
    "name": "tag",
    "kind": "uint"
  },
  "292": {
    "name": "speed",
    "kind": "float"
  },
  "296": {
    "name": "activeComponentId",
    "kind": "uint"
  },
  "297": {
    "name": "mixValue",
    "kind": "float"
  },
  "298": {
    "name": "blendSource",
    "kind": "uint"
  },
  "299": {
    "name": "x",
    "kind": "float"
  },
  "300": {
    "name": "y",
    "kind": "float"
  },
  "301": {
    "name": "xId",
    "kind": "uint"
  },
  "302": {
    "name": "yId",
    "kind": "uint"
  },
  "303": {
    "name": "posX",
    "kind": "float"
  },
  "304": {
    "name": "posY",
    "kind": "float"
  },
  "305": {
    "name": "width",
    "kind": "float"
  },
  "306": {
    "name": "height",
    "kind": "float"
  },
  "307": {
    "name": "originX",
    "kind": "float"
  },
  "308": {
    "name": "originY",
    "kind": "float"
  },
  "312": {
    "name": "joystickFlags",
    "kind": "uint"
  },
  "313": {
    "name": "handleSourceId",
    "kind": "uint"
  },
  "316": {
    "name": "unitsValue",
    "kind": "uint"
  },
  "317": {
    "name": "falloffFrom",
    "kind": "float"
  },
  "318": {
    "name": "falloffTo",
    "kind": "float"
  },
  "319": {
    "name": "offset",
    "kind": "float"
  },
  "320": {
    "name": "axisTag",
    "kind": "uint"
  },
  "321": {
    "name": "axisValue",
    "kind": "float"
  },
  "322": {
    "name": "x",
    "kind": "float"
  },
  "323": {
    "name": "y",
    "kind": "float"
  },
  "324": {
    "name": "opacity",
    "kind": "float"
  },
  "325": {
    "name": "typeValue",
    "kind": "uint"
  },
  "326": {
    "name": "modeValue",
    "kind": "uint"
  },
  "327": {
    "name": "modifyFrom",
    "kind": "float"
  },
  "328": {
    "name": "originX",
    "kind": "float"
  },
  "329": {
    "name": "originY",
    "kind": "float"
  },
  "330": {
    "name": "scaleX",
    "kind": "float"
  },
  "331": {
    "name": "scaleY",
    "kind": "float"
  },
  "332": {
    "name": "rotation",
    "kind": "float"
  },
  "333": {
    "name": "clamp",
    "kind": "uint"
  },
  "334": {
    "name": "strength",
    "kind": "float"
  },
  "335": {
    "name": "modifierFlags",
    "kind": "uint"
  },
  "336": {
    "name": "modifyTo",
    "kind": "float"
  },
  "337": {
    "name": "x1",
    "kind": "float"
  },
  "338": {
    "name": "y1",
    "kind": "float"
  },
  "339": {
    "name": "x2",
    "kind": "float"
  },
  "340": {
    "name": "y2",
    "kind": "float"
  },
  "349": {
    "name": "interpolationType",
    "kind": "uint"
  },
  "350": {
    "name": "interpolatorId",
    "kind": "uint"
  },
  "356": {
    "name": "tag",
    "kind": "uint"
  },
  "357": {
    "name": "featureValue",
    "kind": "uint"
  },
  "359": {
    "name": "cdnUuid",
    "kind": "bytes"
  },
  "362": {
    "name": "cdnBaseUrl",
    "kind": "string"
  },
  "363": {
    "name": "distance",
    "kind": "float"
  },
  "364": {
    "name": "orient",
    "kind": "uint"
  },
  "365": {
    "name": "offset",
    "kind": "uint"
  },
  "366": {
    "name": "originX",
    "kind": "float"
  },
  "367": {
    "name": "originY",
    "kind": "float"
  },
  "370": {
    "name": "lineHeight",
    "kind": "float"
  },
  "371": {
    "name": "paragraphSpacing",
    "kind": "float"
  },
  "372": {
    "name": "originX",
    "kind": "float"
  },
  "373": {
    "name": "originY",
    "kind": "float"
  },
  "376": {
    "name": "quantize",
    "kind": "uint"
  },
  "377": {
    "name": "originValue",
    "kind": "uint"
  },
  "378": {
    "name": "runId",
    "kind": "uint"
  },
  "380": {
    "name": "originX",
    "kind": "float"
  },
  "381": {
    "name": "originY",
    "kind": "float"
  },
  "389": {
    "name": "eventId",
    "kind": "uint"
  },
  "390": {
    "name": "letterSpacing",
    "kind": "float"
  },
  "392": {
    "name": "eventId",
    "kind": "uint"
  },
  "393": {
    "name": "occursValue",
    "kind": "uint"
  },
  "399": {
    "name": "eventId",
    "kind": "uint"
  },
  "400": {
    "name": "nestedInputId",
    "kind": "uint"
  },
  "405": {
    "name": "easingValue",
    "kind": "uint"
  },
  "406": {
    "name": "amplitude",
    "kind": "float"
  },
  "407": {
    "name": "period",
    "kind": "float"
  },
  "408": {
    "name": "assetId",
    "kind": "uint"
  },
  "494": {
    "name": "styleId",
    "kind": "uint"
  },
  "498": {
    "name": "gapHorizontal",
    "kind": "float"
  },
  "499": {
    "name": "gapVertical",
    "kind": "float"
  },
  "500": {
    "name": "maxWidth",
    "kind": "float"
  },
  "501": {
    "name": "maxHeight",
    "kind": "float"
  },
  "502": {
    "name": "minWidth",
    "kind": "float"
  },
  "503": {
    "name": "minHeight",
    "kind": "float"
  },
  "504": {
    "name": "borderLeft",
    "kind": "float"
  },
  "505": {
    "name": "borderRight",
    "kind": "float"
  },
  "506": {
    "name": "borderTop",
    "kind": "float"
  },
  "507": {
    "name": "borderBottom",
    "kind": "float"
  },
  "508": {
    "name": "marginLeft",
    "kind": "float"
  },
  "509": {
    "name": "marginRight",
    "kind": "float"
  },
  "510": {
    "name": "marginTop",
    "kind": "float"
  },
  "511": {
    "name": "marginBottom",
    "kind": "float"
  },
  "512": {
    "name": "paddingLeft",
    "kind": "float"
  },
  "513": {
    "name": "paddingRight",
    "kind": "float"
  },
  "514": {
    "name": "paddingTop",
    "kind": "float"
  },
  "515": {
    "name": "paddingBottom",
    "kind": "float"
  },
  "516": {
    "name": "positionLeft",
    "kind": "float"
  },
  "517": {
    "name": "positionRight",
    "kind": "float"
  },
  "518": {
    "name": "positionTop",
    "kind": "float"
  },
  "519": {
    "name": "positionBottom",
    "kind": "float"
  },
  "520": {
    "name": "flex",
    "kind": "float"
  },
  "521": {
    "name": "flexGrow",
    "kind": "float"
  },
  "522": {
    "name": "flexShrink",
    "kind": "float"
  },
  "523": {
    "name": "flexBasis",
    "kind": "float"
  },
  "524": {
    "name": "aspectRatio",
    "kind": "float"
  },
  "530": {
    "name": "volume",
    "kind": "float"
  },
  "536": {
    "name": "flags",
    "kind": "uint"
  },
  "537": {
    "name": "randomWeight",
    "kind": "uint"
  },
  "538": {
    "name": "fit",
    "kind": "uint"
  },
  "541": {
    "name": "preserveOffset",
    "kind": "uint"
  },
  "549": {
    "name": "viewModelId",
    "kind": "uint"
  },
  "550": {
    "name": "viewModelInstanceId",
    "kind": "uint"
  },
  "554": {
    "name": "viewModelPropertyId",
    "kind": "uint"
  },
  "555": {
    "name": "propertyValue",
    "kind": "color"
  },
  "557": {
    "name": "name",
    "kind": "string"
  },
  "560": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "561": {
    "name": "propertyValue",
    "kind": "string"
  },
  "565": {
    "name": "viewModelReferenceId",
    "kind": "uint"
  },
  "566": {
    "name": "viewModelId",
    "kind": "uint"
  },
  "572": {
    "name": "name",
    "kind": "string"
  },
  "574": {
    "name": "enumId",
    "kind": "uint"
  },
  "575": {
    "name": "propertyValue",
    "kind": "float"
  },
  "577": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "578": {
    "name": "key",
    "kind": "string"
  },
  "579": {
    "name": "value",
    "kind": "string"
  },
  "582": {
    "name": "dataBindPathIds",
    "kind": "bytes"
  },
  "583": {
    "name": "viewModelId",
    "kind": "uint"
  },
  "586": {
    "name": "propertyKey",
    "kind": "uint"
  },
  "587": {
    "name": "flags",
    "kind": "uint"
  },
  "588": {
    "name": "sourcePathIds",
    "kind": "bytes"
  },
  "591": {
    "name": "interpolatorId",
    "kind": "uint"
  },
  "592": {
    "name": "interpolationTime",
    "kind": "float"
  },
  "593": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "606": {
    "name": "intrinsicallySizedValue",
    "kind": "uint"
  },
  "631": {
    "name": "value",
    "kind": "uint"
  },
  "634": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "635": {
    "name": "propertyValue",
    "kind": "string"
  },
  "636": {
    "name": "propertyValue",
    "kind": "float"
  },
  "637": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "638": {
    "name": "propertyValue",
    "kind": "color"
  },
  "639": {
    "name": "linkCornerRadius",
    "kind": "uint"
  },
  "640": {
    "name": "cornerRadiusTL",
    "kind": "float"
  },
  "641": {
    "name": "cornerRadiusTR",
    "kind": "float"
  },
  "642": {
    "name": "cornerRadiusBL",
    "kind": "float"
  },
  "643": {
    "name": "cornerRadiusBR",
    "kind": "float"
  },
  "644": {
    "name": "alignmentX",
    "kind": "float"
  },
  "645": {
    "name": "alignmentY",
    "kind": "float"
  },
  "647": {
    "name": "value",
    "kind": "uint"
  },
  "650": {
    "name": "opValue",
    "kind": "uint"
  },
  "651": {
    "name": "value",
    "kind": "color"
  },
  "652": {
    "name": "value",
    "kind": "float"
  },
  "653": {
    "name": "value",
    "kind": "uint"
  },
  "654": {
    "name": "value",
    "kind": "string"
  },
  "660": {
    "name": "converterId",
    "kind": "uint"
  },
  "662": {
    "name": "name",
    "kind": "string"
  },
  "663": {
    "name": "instanceWidth",
    "kind": "float"
  },
  "664": {
    "name": "instanceHeight",
    "kind": "float"
  },
  "665": {
    "name": "instanceWidthUnitsValue",
    "kind": "uint"
  },
  "666": {
    "name": "instanceHeightUnitsValue",
    "kind": "uint"
  },
  "667": {
    "name": "instanceWidthScaleType",
    "kind": "uint"
  },
  "668": {
    "name": "instanceHeightScaleType",
    "kind": "uint"
  },
  "669": {
    "name": "decimals",
    "kind": "uint"
  },
  "672": {
    "name": "patchIndex",
    "kind": "uint"
  },
  "673": {
    "name": "style",
    "kind": "uint"
  },
  "675": {
    "name": "offset",
    "kind": "float"
  },
  "676": {
    "name": "normalized",
    "kind": "uint"
  },
  "677": {
    "name": "propertyType",
    "kind": "uint"
  },
  "679": {
    "name": "converterId",
    "kind": "uint"
  },
  "681": {
    "name": "operationValue",
    "kind": "float"
  },
  "682": {
    "name": "operationType",
    "kind": "uint"
  },
  "683": {
    "name": "wrapValue",
    "kind": "uint"
  },
  "685": {
    "name": "verticalAlignValue",
    "kind": "uint"
  },
  "686": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "687": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "689": {
    "name": "value",
    "kind": "uint"
  },
  "690": {
    "name": "offset",
    "kind": "float"
  },
  "691": {
    "name": "offsetIsPercentage",
    "kind": "uint"
  },
  "692": {
    "name": "length",
    "kind": "float"
  },
  "693": {
    "name": "lengthIsPercentage",
    "kind": "uint"
  },
  "697": {
    "name": "initialWidth",
    "kind": "float"
  },
  "698": {
    "name": "initialHeight",
    "kind": "float"
  },
  "699": {
    "name": "width",
    "kind": "float"
  },
  "700": {
    "name": "height",
    "kind": "float"
  },
  "703": {
    "name": "fitFromBaseline",
    "kind": "uint"
  },
  "706": {
    "name": "fractionalWidth",
    "kind": "float"
  },
  "707": {
    "name": "fractionalHeight",
    "kind": "float"
  },
  "708": {
    "name": "enumType",
    "kind": "uint"
  },
  "709": {
    "name": "enumType",
    "kind": "uint"
  },
  "711": {
    "name": "sourcePathIds",
    "kind": "bytes"
  },
  "713": {
    "name": "interpolationType",
    "kind": "uint"
  },
  "714": {
    "name": "interpolatorId",
    "kind": "uint"
  },
  "715": {
    "name": "flags",
    "kind": "uint"
  },
  "716": {
    "name": "minInput",
    "kind": "float"
  },
  "717": {
    "name": "maxInput",
    "kind": "float"
  },
  "718": {
    "name": "minOutput",
    "kind": "float"
  },
  "719": {
    "name": "maxOutput",
    "kind": "float"
  },
  "722": {
    "name": "directionValue",
    "kind": "uint"
  },
  "724": {
    "name": "snap",
    "kind": "uint"
  },
  "725": {
    "name": "scrollConstraintId",
    "kind": "uint"
  },
  "726": {
    "name": "physicsId",
    "kind": "uint"
  },
  "727": {
    "name": "physicsTypeValue",
    "kind": "uint"
  },
  "728": {
    "name": "friction",
    "kind": "float"
  },
  "729": {
    "name": "speedMultiplier",
    "kind": "float"
  },
  "730": {
    "name": "elasticFactor",
    "kind": "float"
  },
  "731": {
    "name": "constraintId",
    "kind": "uint"
  },
  "734": {
    "name": "autoSize",
    "kind": "uint"
  },
  "743": {
    "name": "length",
    "kind": "uint"
  },
  "744": {
    "name": "text",
    "kind": "string"
  },
  "745": {
    "name": "padType",
    "kind": "uint"
  },
  "746": {
    "name": "trimType",
    "kind": "uint"
  },
  "747": {
    "name": "blendModeValue",
    "kind": "uint"
  },
  "748": {
    "name": "spaceValue",
    "kind": "uint"
  },
  "749": {
    "name": "strength",
    "kind": "float"
  },
  "750": {
    "name": "offsetX",
    "kind": "float"
  },
  "751": {
    "name": "offsetY",
    "kind": "float"
  },
  "752": {
    "name": "inner",
    "kind": "uint"
  },
  "756": {
    "name": "duration",
    "kind": "float"
  },
  "757": {
    "name": "interpolationType",
    "kind": "uint"
  },
  "758": {
    "name": "interpolatorId",
    "kind": "uint"
  },
  "759": {
    "name": "scrollOffsetX",
    "kind": "float"
  },
  "760": {
    "name": "scrollOffsetY",
    "kind": "float"
  },
  "761": {
    "name": "scrollPercentX",
    "kind": "float"
  },
  "762": {
    "name": "scrollPercentY",
    "kind": "float"
  },
  "763": {
    "name": "scrollIndex",
    "kind": "float"
  },
  "764": {
    "name": "flags",
    "kind": "uint"
  },
  "765": {
    "name": "decimals",
    "kind": "uint"
  },
  "766": {
    "name": "colorFormat",
    "kind": "string"
  },
  "770": {
    "name": "isHole",
    "kind": "uint"
  },
  "775": {
    "name": "operationType",
    "kind": "uint"
  },
  "776": {
    "name": "functionType",
    "kind": "uint"
  },
  "777": {
    "name": "operationValue",
    "kind": "float"
  },
  "778": {
    "name": "targetId",
    "kind": "uint"
  },
  "779": {
    "name": "radial",
    "kind": "uint"
  },
  "781": {
    "name": "length",
    "kind": "float"
  },
  "782": {
    "name": "orient",
    "kind": "uint"
  },
  "783": {
    "name": "start",
    "kind": "float"
  },
  "784": {
    "name": "end",
    "kind": "float"
  },
  "785": {
    "name": "strength",
    "kind": "float"
  },
  "786": {
    "name": "offset",
    "kind": "float"
  },
  "798": {
    "name": "libraryId",
    "kind": "uint"
  },
  "799": {
    "name": "libraryVersionId",
    "kind": "uint"
  },
  "800": {
    "name": "listSource",
    "kind": "uint"
  },
  "806": {
    "name": "computedLocalX",
    "kind": "float"
  },
  "807": {
    "name": "computedLocalY",
    "kind": "float"
  },
  "808": {
    "name": "computedWorldX",
    "kind": "float"
  },
  "809": {
    "name": "computedWorldY",
    "kind": "float"
  },
  "810": {
    "name": "computedWidth",
    "kind": "float"
  },
  "811": {
    "name": "computedHeight",
    "kind": "float"
  },
  "814": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "816": {
    "name": "viewModelId",
    "kind": "uint"
  },
  "817": {
    "name": "text",
    "kind": "string"
  },
  "818": {
    "name": "selectionRadius",
    "kind": "float"
  },
  "823": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "824": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "835": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "836": {
    "name": "propertyValue",
    "kind": "color"
  },
  "846": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "848": {
    "name": "scriptAssetId",
    "kind": "uint"
  },
  "850": {
    "name": "virtualize",
    "kind": "uint"
  },
  "851": {
    "name": "infinite",
    "kind": "uint"
  },
  "856": {
    "name": "instanceWidthUnitsValue",
    "kind": "uint"
  },
  "858": {
    "name": "artboardId",
    "kind": "uint"
  },
  "859": {
    "name": "instanceWidth",
    "kind": "float"
  },
  "860": {
    "name": "instanceHeight",
    "kind": "float"
  },
  "861": {
    "name": "instanceHeightUnitsValue",
    "kind": "uint"
  },
  "862": {
    "name": "instanceWidthScaleType",
    "kind": "uint"
  },
  "863": {
    "name": "instanceHeightScaleType",
    "kind": "uint"
  },
  "864": {
    "name": "computedRootX",
    "kind": "float"
  },
  "865": {
    "name": "computedRootY",
    "kind": "float"
  },
  "866": {
    "name": "dataBindPathIds",
    "kind": "bytes"
  },
  "868": {
    "name": "viewModelPathIds",
    "kind": "bytes"
  },
  "870": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "871": {
    "name": "viewModelPathIds",
    "kind": "bytes"
  },
  "872": {
    "name": "propertyValue",
    "kind": "uint"
  },
  "873": {
    "name": "enumId",
    "kind": "uint"
  },
  "874": {
    "name": "listSource",
    "kind": "uint"
  },
  "875": {
    "name": "symbolTypeValue",
    "kind": "uint"
  },
  "876": {
    "name": "artboardId",
    "kind": "uint"
  },
  "887": {
    "name": "randomModeValue",
    "kind": "uint"
  },
  "888": {
    "name": "distanceEnd",
    "kind": "float"
  },
  "889": {
    "name": "distanceOffset",
    "kind": "float"
  },
  "891": {
    "name": "interactive",
    "kind": "uint"
  },
  "892": {
    "name": "scriptAssetId",
    "kind": "uint"
  },
  "893": {
    "name": "generatorFunctionRef",
    "kind": "uint"
  },
  "894": {
    "name": "threshold",
    "kind": "float"
  },
  "895": {
    "name": "isPaused",
    "kind": "uint"
  },
  "907": {
    "name": "speed",
    "kind": "float"
  },
  "908": {
    "name": "quantize",
    "kind": "float"
  },
  "911": {
    "name": "signature",
    "kind": "bytes"
  },
  "912": {
    "name": "scriptAssetId",
    "kind": "uint"
  },
  "914": {
    "name": "isModule",
    "kind": "uint"
  },
  "920": {
    "name": "path",
    "kind": "bytes"
  },
  "921": {
    "name": "isRelative",
    "kind": "uint"
  },
  "922": {
    "name": "targetId",
    "kind": "uint"
  },
  "926": {
    "name": "folderPath",
    "kind": "string"
  },
  "930": {
    "name": "scriptAssetId",
    "kind": "uint"
  },
  "931": {
    "name": "scriptAssetId",
    "kind": "uint"
  },
  "932": {
    "name": "textRunListSource",
    "kind": "uint"
  },
  "934": {
    "name": "artboardId",
    "kind": "uint"
  },
  "935": {
    "name": "viewModelId",
    "kind": "uint"
  },
  "952": {
    "name": "targetId",
    "kind": "uint"
  },
  "953": {
    "name": "canFocus",
    "kind": "uint"
  },
  "954": {
    "name": "canTouch",
    "kind": "uint"
  },
  "955": {
    "name": "canTraverse",
    "kind": "uint"
  },
  "956": {
    "name": "edgeBehaviorValue",
    "kind": "uint"
  },
  "957": {
    "name": "componentProps",
    "kind": "uint"
  },
  "962": {
    "name": "eventId",
    "kind": "uint"
  },
  "963": {
    "name": "viewModelPathIds",
    "kind": "bytes"
  },
  "965": {
    "name": "listenerTypeValue",
    "kind": "uint"
  },
  "966": {
    "name": "listSource",
    "kind": "uint"
  },
  "971": {
    "name": "keyType",
    "kind": "uint"
  },
  "972": {
    "name": "keyPhase",
    "kind": "uint"
  },
  "973": {
    "name": "modifiers",
    "kind": "uint"
  },
  "974": {
    "name": "fit",
    "kind": "uint"
  },
  "975": {
    "name": "alignmentX",
    "kind": "float"
  },
  "976": {
    "name": "alignmentY",
    "kind": "float"
  },
  "977": {
    "name": "objectId",
    "kind": "uint"
  },
  "978": {
    "name": "propertyKey",
    "kind": "uint"
  },
  "979": {
    "name": "multiline",
    "kind": "uint"
  },
  "980": {
    "name": "flags",
    "kind": "uint"
  },
  "981": {
    "name": "viewModelType",
    "kind": "uint"
  },
  "982": {
    "name": "role",
    "kind": "uint"
  },
  "983": {
    "name": "label",
    "kind": "string"
  },
  "984": {
    "name": "value",
    "kind": "string"
  },
  "985": {
    "name": "hint",
    "kind": "string"
  },
  "986": {
    "name": "headingLevel",
    "kind": "uint"
  },
  "987": {
    "name": "traitFlags",
    "kind": "uint"
  },
  "988": {
    "name": "stateFlags",
    "kind": "uint"
  },
  "989": {
    "name": "isExpandable",
    "kind": "uint"
  },
  "990": {
    "name": "isSelectable",
    "kind": "uint"
  },
  "991": {
    "name": "isCheckable",
    "kind": "uint"
  },
  "992": {
    "name": "isToggleable",
    "kind": "uint"
  },
  "993": {
    "name": "isRequirable",
    "kind": "uint"
  },
  "994": {
    "name": "isEnablable",
    "kind": "uint"
  },
  "995": {
    "name": "isFocusable",
    "kind": "uint"
  },
  "996": {
    "name": "isExpanded",
    "kind": "uint"
  },
  "997": {
    "name": "isSelected",
    "kind": "uint"
  },
  "998": {
    "name": "isChecked",
    "kind": "uint"
  },
  "999": {
    "name": "isMixed",
    "kind": "uint"
  },
  "1000": {
    "name": "isToggled",
    "kind": "uint"
  },
  "1001": {
    "name": "isRequired",
    "kind": "uint"
  },
  "1002": {
    "name": "isDisabled",
    "kind": "uint"
  },
  "1003": {
    "name": "isFocused",
    "kind": "uint"
  },
  "1004": {
    "name": "isHidden",
    "kind": "uint"
  },
  "1005": {
    "name": "isLiveRegion",
    "kind": "uint"
  },
  "1006": {
    "name": "isReadOnly",
    "kind": "uint"
  },
  "1007": {
    "name": "isModal",
    "kind": "uint"
  },
  "1008": {
    "name": "isObscured",
    "kind": "uint"
  },
  "1009": {
    "name": "isMultiline",
    "kind": "uint"
  },
  "1010": {
    "name": "actionType",
    "kind": "uint"
  },
  "1011": {
    "name": "traversalKind",
    "kind": "uint"
  },
  "1014": {
    "name": "isStateful",
    "kind": "uint"
  },
  "1015": {
    "name": "scriptAssetId",
    "kind": "uint"
  },
  "1018": {
    "name": "mapping",
    "kind": "uint"
  },
  "1019": {
    "name": "inputIndex",
    "kind": "uint"
  },
  "1020": {
    "name": "buttonPhase",
    "kind": "uint"
  },
  "1021": {
    "name": "kind",
    "kind": "uint"
  },
  "1022": {
    "name": "serializedImplementedMethods",
    "kind": "uint"
  },
  "1023": {
    "name": "velocityX",
    "kind": "float"
  },
  "1024": {
    "name": "velocityY",
    "kind": "float"
  },
  "1025": {
    "name": "scrollActive",
    "kind": "uint"
  },
  "1026": {
    "name": "verticalTrimValue",
    "kind": "uint"
  },
  "1027": {
    "name": "verticalTrimTopValue",
    "kind": "uint"
  },
  "1028": {
    "name": "verticalTrimBottomValue",
    "kind": "uint"
  },
  "1029": {
    "name": "dragMultiplier",
    "kind": "float"
  },
  "1033": {
    "name": "focusFlags",
    "kind": "uint"
  },
  "1037": {
    "name": "scopeLibraryId",
    "kind": "uint"
  },
  "1038": {
    "name": "scopeLibraryVersionId",
    "kind": "uint"
  },
  "1040": {
    "name": "originX",
    "kind": "float"
  },
  "1041": {
    "name": "originY",
    "kind": "float"
  }
};
