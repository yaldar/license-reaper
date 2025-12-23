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
  const [candidates, setCandidates] = useState([]);
  const [status, setStatus] = useState('idle');


  useEffect(() => {
    invoke('getSavings').then(setSavings).catch(console.error);
    invoke('getWhitelist').then(setWhitelist).catch(console.error);
    invoke('getCandidates').then(setCandidates).catch(console.error);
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
    setStatus('running');
    try {
      await invoke('runReaperManual');
      setStatus('done');
      // Refresh after run
      invoke('getSavings').then(setSavings);
      invoke('getCandidates').then(setCandidates);
    } catch (err) {
      console.error(err);
      setStatus('error');
    }
  };

  const notifyUser = async (accountId) => {
    await invoke('notifyUser', { accountId });
    // In a real app, we might update a state to show "Notified"
  };


  return (
    <Stack space="space.200">
      <Heading as="h1">License Reaper</Heading>

      <SectionMessage title="Status" appearance="info">
        <Text>Automatic deactivation runs every 24 hours.</Text>
        <Text>Estimated Savings: ${savings}</Text>
        <Stack space="space.100" alignInline="start">
          <Button
            onClick={runReaper}
            appearance="primary"
            isLoading={status === 'running'}
            isDisabled={status === 'running'}
          >
            Run Reaper Now
          </Button>
          {status === 'done' && <Text appearance="success">Success! Check logs for details.</Text>}
          {status === 'error' && <Text appearance="error">Error occurred. Check browser console.</Text>}
        </Stack>
      </SectionMessage>

      <Stack space="space.200">
        <Heading as="h2">Pending Removal</Heading>
        <Text>Users inactive for {'>'}30 days who are NOT whitelisted.</Text>
        {candidates && candidates.map(user => (
          <Stack key={user.accountId} space="space.100" alignInline="center" grow>
            <Text>{user.displayName} (ID: {user.accountId})</Text>
            <Stack space="space.100" orientation="horizontal">
              <Button onClick={() => addToWhitelist({ accountId: user.accountId })}>Whitelist</Button>
              <Button onClick={() => notifyUser(user.accountId)}>Notify</Button>
            </Stack>
          </Stack>
        ))}
        {(!candidates || candidates.length === 0) && <Text>No users pending removal.</Text>}
      </Stack>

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
