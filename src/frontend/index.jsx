import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text,
  Heading,
  Stack,
  SectionMessage,
  Button,
  Form,
  Textfield
} from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [savings, setSavings] = useState(0);
  const [whitelist, setWhitelist] = useState([]);

  useEffect(() => {
    invoke('getSavings').then(setSavings).catch(console.error);
    invoke('getWhitelist').then(setWhitelist).catch(console.error);
  }, []);

  const addToWhitelist = async (formData) => {
    const accountId = formData.accountId;
    if (!accountId) return;
    const newList = await invoke('addToWhitelist', { accountId });
    setWhitelist(newList);
  };

  const removeFromWhitelist = async (accountId) => {
    const newList = await invoke('removeFromWhitelist', { accountId });
    setWhitelist(newList);
  };

  const runReaper = async () => {
    await invoke('runReaperManual');
  };

  return (
    <Stack space="space.200">
      <Heading as="h1">License Reaper</Heading>

      <SectionMessage title="Status" appearance="info">
        <Text>Automatic deactivation runs every 24 hours.</Text>
        <Text>Estimated Savings: ${savings}</Text>
        <Button onClick={runReaper} appearance="primary">Run Reaper Now</Button>
      </SectionMessage>

      <Heading as="h2">Manage Whitelist</Heading>
      <Text>Users in this list will NOT be deactivated even if inactive.</Text>

      <Form onSubmit={addToWhitelist}>
        <Textfield name="accountId" label="User Account ID" />
        <Button type="submit" appearance="primary">Add to Whitelist</Button>
      </Form>

      <Stack space="space.100">
        <Heading as="h3">Current Whitelist</Heading>
        {whitelist && whitelist.map(id => (
          <Stack key={id} space="space.050">
            <Text>{id}</Text>
            <Button onClick={() => removeFromWhitelist(id)}>Remove</Button>
          </Stack>
        ))}
        {(!whitelist || whitelist.length === 0) && <Text>No users whitelisted.</Text>}
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
