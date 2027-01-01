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
  type IamPlatformRolesProvides,
  registerIamPlatformRolesBindings,
  registerIamPlatformRolesCommands,
  registerIamPlatformRolesQueries,
  registerIamPlatformRolesSubscribers,
} from '@/iam/di/slices/iam-platform-roles-slice';
import {
  type IamRolesProvides,
  registerIamRolesBindings,
  registerIamRolesCommands,
  registerIamRolesQueries,
  registerIamRolesSubscribers,
} from '@/iam/di/slices/iam-roles-slice';
import {
  type IamStaffProvides,
  registerIamStaffBindings,
  registerIamStaffCommands,
  registerIamStaffQueries,
  registerIamStaffSubscribers,
} from '@/iam/di/slices/iam-staff-slice';
import {
  type IamTerminalsProvides,
  registerIamTerminalsBindings,
  registerIamTerminalsCommands,
  registerIamTerminalsQueries,
  registerIamTerminalsSubscribers,
} from '@/iam/di/slices/iam-terminals-slice';
import { iamRoutes } from '@/iam/services/iam-routes';

type IamProvides = IamAuthProvides &
  IamRolesProvides &
  IamStaffProvides &
  IamPlatformRolesProvides &
  IamCustomerProvides &
  IamTerminalsProvides;

// Bounded context definition composing the 6 IAM feature slices via native Inferdi container.use(...)
export const iamModule = defineBoundedContext<IamProvides>({
  name: 'Iam',
  module: (container) =>
    container
      .use(registerIamAuthBindings)
      .use(registerIamRolesBindings)
      .use(registerIamStaffBindings)
      .use(registerIamPlatformRolesBindings)
      .use(registerIamCustomerBindings)
      .use(registerIamTerminalsBindings),
  commands: (c, commandBus) => {
    registerIamAuthCommands(c, commandBus);
    registerIamRolesCommands(c, commandBus);
    registerIamStaffCommands(c, commandBus);
    registerIamPlatformRolesCommands(c, commandBus);
    registerIamCustomerCommands(c, commandBus);
    registerIamTerminalsCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerIamAuthQueries(c, queryBus);
    registerIamRolesQueries(c, queryBus);
    registerIamStaffQueries(c, queryBus);
    registerIamPlatformRolesQueries(c, queryBus);
    registerIamCustomerQueries(c, queryBus);
    registerIamTerminalsQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerIamRolesSubscribers(scope, bus);
    registerIamPlatformRolesSubscribers(scope, bus);
    registerIamStaffSubscribers(scope, bus);
    registerIamCustomerSubscribers(scope, bus);
    registerIamTerminalsSubscribers(scope, bus);
  },
  routes: () => [
    {
      basePath: '/api',
      router: iamRoutes,
    },
  ],
});
