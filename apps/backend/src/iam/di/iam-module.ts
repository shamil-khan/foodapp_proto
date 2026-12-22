import { defineBoundedContext } from '@/core/di/bounded-context';
import {
  type IamAuthProvides,
  registerIamAuthBindings,
  registerIamAuthCommands,
  registerIamAuthQueries,
} from '@/iam/di/slices/iam-auth-slice';
import {
  type IamCustomerProvides,
  registerIamCustomerBindings,
  registerIamCustomerCommands,
  registerIamCustomerQueries,
  registerIamCustomerSubscribers,
} from '@/iam/di/slices/iam-customer-slice';
import {
  type IamDevicesProvides,
  registerIamDevicesBindings,
  registerIamDevicesCommands,
  registerIamDevicesQueries,
  registerIamDevicesSubscribers,
} from '@/iam/di/slices/iam-devices-slice';
import {
  type IamStaffRolesProvides,
  registerIamStaffRolesBindings,
  registerIamStaffRolesCommands,
  registerIamStaffRolesQueries,
  registerIamStaffRolesSubscribers,
} from '@/iam/di/slices/iam-staff-roles-slice';
import { iamRoutes } from '@/iam/services/iam-routes';

type IamProvides = IamAuthProvides &
  IamStaffRolesProvides &
  IamCustomerProvides &
  IamDevicesProvides;

// Bounded context definition composing the 4 IAM feature slices via native Inferdi container.use(...)
export const iamModule = defineBoundedContext<IamProvides>({
  name: 'Iam',
  module: (container) =>
    container
      .use(registerIamAuthBindings)
      .use(registerIamStaffRolesBindings)
      .use(registerIamCustomerBindings)
      .use(registerIamDevicesBindings),
  commands: (c, commandBus) => {
    registerIamAuthCommands(c, commandBus);
    registerIamStaffRolesCommands(c, commandBus);
    registerIamCustomerCommands(c, commandBus);
    registerIamDevicesCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerIamAuthQueries(c, queryBus);
    registerIamStaffRolesQueries(c, queryBus);
    registerIamCustomerQueries(c, queryBus);
    registerIamDevicesQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerIamStaffRolesSubscribers(scope, bus);
    registerIamCustomerSubscribers(scope, bus);
    registerIamDevicesSubscribers(scope, bus);
  },
  routes: () => [
    {
      basePath: '/api',
      router: iamRoutes,
    },
  ],
});
