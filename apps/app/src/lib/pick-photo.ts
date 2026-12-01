import { Platform } from 'react-native';

/** Photos are chosen in the browser for now; natively the photo library follows (spec 0004). */
export const CAN_PICK_PHOTO = Platform.OS === 'web';
