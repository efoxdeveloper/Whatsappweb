import type { ComponentType } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faWhatsapp } from '@fortawesome/free-brands-svg-icons';
import {
  faAddressBook,
  faAngleDown,
  faAngleLeft,
  faAngleRight,
  faArchive,
  faArrowLeft,
  faArrowRight,
  faBell,
  faCalendarDays,
  faChartLine,
  faCheck,
  faCircleCheck,
  faCircleExclamation,
  faCircleInfo,
  faCircleQuestion,
  faCircleXmark,
  faClipboard,
  faClock,
  faCode,
  faDatabase,
  faFaceSmile,
  faFile,
  faFileImport,
  faFloppyDisk,
  faGear,
  faKey,
  faLink,
  faList,
  faMessage,
  faPaperPlane,
  faPaperclip,
  faPlus,
  faPowerOff,
  faQrcode,
  faRefresh,
  faRightFromBracket,
  faMagnifyingGlass,
  faServer,
  faShareNodes,
  faTableColumns,
  faTrashCan,
  faUpload,
  faUser,
  faUserGroup,
  faUserPlus,
  faUsers,
  faWallet,
} from '@fortawesome/free-solid-svg-icons';

export type AppIconType = ComponentType<{ size?: number; className?: string }>;

function icon(definition: IconDefinition): AppIconType {
  return function FontAwesomeAppIcon({ size = 16, className }: { size?: number; className?: string }) {
    return <FontAwesomeIcon icon={definition} className={className} style={{ width: size, height: size }} />;
  };
}

export const Activity = icon(faChartLine);
export const Add = icon(faPlus);
export const Api = icon(faServer);
export const AppConnectivity = icon(faLink);
export const Archive = icon(faArchive);
export const ArrowLeft = icon(faArrowLeft);
export const ArrowRight = icon(faArrowRight);
export const Attachment = icon(faPaperclip);
export const Calendar = icon(faCalendarDays);
export const Chat = icon(faMessage);
export const Checkmark = icon(faCheck);
export const CheckmarkFilled = icon(faCircleCheck);
export const CheckmarkOutline = icon(faCircleCheck);
export const ChevronDown = icon(faAngleDown);
export const ChevronLeft = icon(faAngleLeft);
export const ChevronRight = icon(faAngleRight);
export const CloseFilled = icon(faCircleXmark);
export const CloudLogging = icon(faDatabase);
export const Code = icon(faCode);
export const Copy = icon(faClipboard);
export const Dashboard = icon(faTableColumns);
export const Document = icon(faFile);
export const DocumentImport = icon(faFileImport);
export const Edit = icon(faFloppyDisk);
export const ErrorFilled = icon(faCircleExclamation);
export const ErrorOutline = icon(faCircleXmark);
export const FaceSatisfied = icon(faFaceSmile);
export const Group = icon(faUsers);
export const Help = icon(faCircleQuestion);
export const ImportExport = icon(faUpload);
export const Information = icon(faCircleInfo);
export const InformationFilled = icon(faCircleInfo);
export const Key = icon(faKey);
export const List = icon(faList);
export const Logout = icon(faRightFromBracket);
export const MessageQueue = icon(faMessage);
export const Notification = icon(faBell);
export const QrCode = icon(faQrcode);
export const Renew = icon(faRefresh);
export const Save = icon(faFloppyDisk);
export const Search = icon(faMagnifyingGlass);
export const Send = icon(faPaperPlane);
export const Settings = icon(faGear);
export const Template = icon(faAddressBook);
export const Time = icon(faClock);
export const TrashCan = icon(faTrashCan);
export const Unlink = icon(faPowerOff);
export const UserAvatar = icon(faUser);
export const UserFollow = icon(faUserPlus);
export const UserMultiple = icon(faUserGroup);
export const View = icon(faCircleInfo);
export const WarningFilled = icon(faCircleExclamation);
export const Webhook = icon(faShareNodes);
export const Wallet = icon(faWallet);
export const WhatsAppLogo = icon(faWhatsapp);
